import type { ChildProcess } from 'node:child_process';
import type { FastifyReply, FastifyRequest } from 'fastify';

/** Default maximum number of jobs waiting for a free slot. */
export const DEFAULT_MAX_QUEUED = 20;
/** Default maximum runtime of a job process (2 hours). */
export const DEFAULT_JOB_TIMEOUT_MS = 2 * 60 * 60 * 1000;
/** Time between SIGTERM and SIGKILL when a job exceeds its time limit. */
export const KILL_GRACE_MS = 5000;
export const TIMEOUT_ERROR = 'Job exceeded time limit';

/** Thrown by a job manager's submit() when its queue is full. Routes map it to 429. */
export class QueueFullError extends Error {
  constructor() {
    super('Server is busy: too many queued jobs, try again later');
    this.name = 'QueueFullError';
  }
}

/** Send SIGTERM, then SIGKILL if the process has not closed after the grace period. */
export function killWithGrace(proc: ChildProcess, graceMs: number = KILL_GRACE_MS): void {
  proc.kill('SIGTERM');
  const timer = setTimeout(() => proc.kill('SIGKILL'), graceMs);
  timer.unref?.();
  proc.once('close', () => clearTimeout(timer));
}

/**
 * Waits for every task to settle, so cleanup after a failure cannot race a task
 * still writing, then rethrows the first failure.
 */
export async function settleAll(tasks: readonly Promise<unknown>[]): Promise<void> {
  const results = await Promise.allSettled(tasks);
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed) throw failed.reason;
}

/** A held submission slot; release() is idempotent. */
export interface Reservation {
  release(): void;
}

/** Counts submissions that hold a slot but are not yet a queued or running job. */
export class InFlightSubmissions {
  private count = 0;

  get size(): number {
    return this.count;
  }

  acquire(): Reservation {
    this.count++;
    let released = false;
    return {
      release: () => {
        if (released) return;
        released = true;
        this.count--;
      },
    };
  }
}

/**
 * Hooks for a submit route that reserve a job slot in onRequest, before the
 * (possibly large) body is read, and answer 429 when none is free. The slot is
 * released when the request ends however it ends (response, client abort,
 * timeout); the handler passes reservationFor(request) to submit(), which
 * releases it once the job is queued or running.
 */
export function submitSlotHooks(manager: { reserve(): Reservation | undefined }) {
  const reservations = new WeakMap<FastifyRequest, Reservation>();
  const release = async (request: FastifyRequest): Promise<void> => {
    reservations.get(request)?.release();
  };
  return {
    reservationFor: (request: FastifyRequest): Reservation | undefined => reservations.get(request),
    hooks: {
      onRequest: async (request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> => {
        const reservation = manager.reserve();
        if (!reservation) {
          return reply.status(429).send({ error: new QueueFullError().message });
        }
        reservations.set(request, reservation);
        return undefined;
      },
      onResponse: release,
      onRequestAbort: release,
      onTimeout: release,
    },
  };
}
