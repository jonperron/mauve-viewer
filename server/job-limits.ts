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
 * onRequest hook for submit routes: answers 429 before the (possibly large) body
 * is read when the manager could not accept the job anyway.
 */
export function rejectWhenFull(manager: { isFull(): boolean }) {
  return async (_request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> => {
    if (manager.isFull()) {
      return reply.status(429).send({ error: new QueueFullError().message });
    }
    return undefined;
  };
}
