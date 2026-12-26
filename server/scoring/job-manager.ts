import { randomUUID } from 'node:crypto';
import {
  spawn as defaultSpawn,
  type ChildProcess,
  type SpawnOptions,
} from 'node:child_process';
import {
  mkdir as defaultMkdir,
  writeFile as defaultWriteFile,
  readFile as defaultReadFile,
  rm as defaultRm,
} from 'node:fs/promises';
import { join } from 'node:path';
import type {
  ScoringJobStatus,
  ScoringJobStatusResponse,
  ScoringRequest,
  ScoringResult,
} from './types.js';
import { buildScoringCommand } from './command-builder.js';
import {
  DEFAULT_JOB_TIMEOUT_MS,
  DEFAULT_MAX_QUEUED,
  InFlightSubmissions,
  QueueFullError,
  settleAll,
  type Reservation,
  TIMEOUT_ERROR,
  killWithGrace,
} from '../job-limits.js';

/** I/O functions injected for testability. Defaults to Node.js built-ins. */
export interface ScoringJobManagerIO {
  readonly spawn: (
    cmd: string,
    args: readonly string[],
    opts: SpawnOptions,
  ) => ChildProcess;
  readonly mkdir: typeof defaultMkdir;
  readonly writeFile: typeof defaultWriteFile;
  readonly readFile: typeof defaultReadFile;
  readonly rm: typeof defaultRm;
}

const defaultIO: ScoringJobManagerIO = {
  spawn: defaultSpawn,
  mkdir: defaultMkdir,
  writeFile: defaultWriteFile,
  readFile: defaultReadFile,
  rm: defaultRm,
};

export interface ScoringJobManagerConfig {
  /** Directory containing progressiveMauve binary */
  readonly binaryDir: string;
  /** Directory where job working directories are created */
  readonly workDir: string;
  readonly maxConcurrent: number;
  /** Maximum jobs waiting for a slot; submit() throws QueueFullError beyond it. */
  readonly maxQueued?: number;
  /** Maximum runtime of a job process before it is killed and marked failed. */
  readonly timeoutMs?: number;
  /** Milliseconds to keep job state after completion. Use -1 to disable cleanup. */
  readonly cleanupDelayMs?: number;
  readonly io?: Partial<ScoringJobManagerIO>;
}

interface Job {
  readonly id: string;
  readonly options: ScoringRequest['options'];
  /** Sequence files written at submit; content is not kept in memory. */
  readonly refPath: string;
  readonly asmPath: string;
  readonly jobDir: string;
  status: ScoringJobStatus;
  error?: string;
  process?: ChildProcess;
  timer?: ReturnType<typeof setTimeout>;
  slotReleased: boolean;
}

/** Sanitize a filename to prevent path traversal */
function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export class ScoringJobManager {
  private readonly config: ScoringJobManagerConfig;
  private readonly io: ScoringJobManagerIO;
  private readonly jobs = new Map<string, Job>();
  private runningCount = 0;
  private readonly queue: string[] = [];
  private readonly cleanupDelayMs: number;
  private readonly maxQueued: number;
  private readonly timeoutMs: number;
  /** Reserved slots not yet a queued or running job (uploads in progress, dir being written). */
  private readonly inFlight = new InFlightSubmissions();

  constructor(config: ScoringJobManagerConfig) {
    this.config = config;
    this.io = { ...defaultIO, ...config.io };
    this.cleanupDelayMs = config.cleanupDelayMs ?? 5 * 60 * 1000;
    this.maxQueued = config.maxQueued ?? DEFAULT_MAX_QUEUED;
    this.timeoutMs = config.timeoutMs ?? DEFAULT_JOB_TIMEOUT_MS;
  }

  /** True when no slot is free: running + queued + reserved has reached maxConcurrent + maxQueued. */
  isFull(): boolean {
    const occupied = this.runningCount + this.queue.length + this.inFlight.size;
    return occupied >= this.config.maxConcurrent + this.maxQueued;
  }

  /** Reserves a slot for a submission whose body is still arriving; undefined when full. */
  reserve(): Reservation | undefined {
    return this.isFull() ? undefined : this.inFlight.acquire();
  }

  /**
   * Creates a job. Pass the reservation taken by reserve() for this request, or
   * none to reserve here; either way it is released once the job is queued or
   * running, or when submit() fails.
   */
  async submit(request: ScoringRequest, reservation?: Reservation): Promise<string> {
    const slot = reservation ?? this.reserve();
    if (!slot) {
      throw new QueueFullError();
    }
    try {
      return await this.createJob(request);
    } finally {
      slot.release();
    }
  }

  private async createJob(request: ScoringRequest): Promise<string> {
    const jobId = randomUUID();
    const jobDir = join(this.config.workDir, jobId);
    const refPath = join(jobDir, `ref_${sanitizeFilename(request.reference.name)}`);
    const asmPath = join(jobDir, `asm_${sanitizeFilename(request.assembly.name)}`);
    try {
      await this.io.mkdir(jobDir, { recursive: true });
      await settleAll([
        this.io.writeFile(refPath, request.reference.content, 'utf-8'),
        this.io.writeFile(asmPath, request.assembly.content, 'utf-8'),
      ]);
    } catch (err) {
      await this.io.rm(jobDir, { recursive: true, force: true }).catch(() => undefined);
      throw err;
    }

    const job: Job = {
      id: jobId,
      options: request.options,
      refPath,
      asmPath,
      jobDir,
      status: 'queued',
      slotReleased: false,
    };
    this.jobs.set(jobId, job);

    if (this.runningCount < this.config.maxConcurrent) {
      // startJob resolves when the process exits; do not hold the request until then
      void this.startJob(job);
    } else {
      this.queue.push(jobId);
    }

    return jobId;
  }

  getStatus(jobId: string): ScoringJobStatusResponse | undefined {
    const job = this.jobs.get(jobId);
    if (!job) return undefined;
    return {
      jobId: job.id,
      status: job.status,
      error: job.error,
    };
  }

  cancel(jobId: string): boolean {
    const job = this.jobs.get(jobId);
    if (!job) return false;
    if (job.status !== 'queued' && job.status !== 'running') return false;

    clearTimeout(job.timer);
    if (job.process && !job.process.killed) {
      job.process.kill('SIGTERM');
    }

    const queueIdx = this.queue.indexOf(jobId);
    if (queueIdx >= 0) {
      this.queue.splice(queueIdx, 1); // Intentional mutation of internal queue
      this.scheduleCleanup(job.id);
    }

    job.status = 'cancelled';
    return true;
  }

  async getResult(jobId: string): Promise<ScoringResult | undefined> {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== 'completed') return undefined;

    const outputPath = join(job.jobDir, 'output.xmfa');
    try {
      const alignment = await this.io.readFile(outputPath, 'utf-8') as string;
      return { alignment };
    } catch {
      return undefined;
    }
  }

  private async startJob(job: Job): Promise<void> {
    this.runningCount++;
    job.status = 'running';

    try {
      const outputPath = join(job.jobDir, 'output.xmfa');

      const args = buildScoringCommand(
        this.config.binaryDir,
        job.options,
        outputPath,
        [job.refPath, job.asmPath],
      );

      const [cmd, ...cmdArgs] = args as [string, ...string[]];
      const child = this.io.spawn(cmd, cmdArgs, {
        cwd: job.jobDir,
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      job.process = child;
      job.timer = setTimeout(() => this.timeOut(job), this.timeoutMs);
      job.timer.unref?.();

      await new Promise<void>((resolve) => {
        child.on('close', (code) => {
          clearTimeout(job.timer);
          this.releaseSlot(job);
          // Cancelled or timed-out jobs already have their final status
          if (job.status === 'running' && code === 0) {
            job.status = 'completed';
          } else if (job.status === 'running') {
            job.status = 'failed';
            job.error = `Scoring process exited with code ${code ?? 'null'}`;
          }
          this.scheduleCleanup(job.id);
          resolve();
        });

        child.on('error', (err) => {
          clearTimeout(job.timer);
          this.releaseSlot(job);
          if (job.status === 'running') {
            job.status = 'failed';
            job.error = err.message;
          }
          this.scheduleCleanup(job.id);
          resolve();
        });
      });
    } catch (err) {
      this.releaseSlot(job);
      job.status = 'failed';
      job.error = err instanceof Error ? err.message : String(err);
      this.scheduleCleanup(job.id);
    }
  }

  /** Mark a still-running job failed and kill it; its close handler releases the slot. */
  private timeOut(job: Job): void {
    if (job.status !== 'running' || !job.process) return;
    job.status = 'failed';
    job.error = TIMEOUT_ERROR;
    killWithGrace(job.process);
  }

  private releaseSlot(job: Job): void {
    if (job.slotReleased) return;
    job.slotReleased = true;
    this.runningCount--;
    this.drainQueue();
  }

  private drainQueue(): void {
    while (this.queue.length > 0 && this.runningCount < this.config.maxConcurrent) {
      const nextId = this.queue.shift()!;
      const nextJob = this.jobs.get(nextId);
      if (nextJob && nextJob.status === 'queued') {
        void this.startJob(nextJob);
      }
    }
  }

  private scheduleCleanup(jobId: string): void {
    if (this.cleanupDelayMs < 0) return;
    setTimeout(() => {
      const job = this.jobs.get(jobId);
      if (job) {
        this.jobs.delete(jobId);
        void this.io.rm(job.jobDir, { recursive: true, force: true });
      }
    }, this.cleanupDelayMs);
  }
}
