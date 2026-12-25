import type { ChildProcess } from 'node:child_process';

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

/** Read status through a call so TypeScript does not keep a narrowing from before an await. */
export function isCancelled(job: { readonly status: string }): boolean {
  return job.status === 'cancelled';
}
