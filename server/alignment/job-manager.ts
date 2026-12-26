import { randomUUID } from 'node:crypto';
import { spawn as defaultSpawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import {
  mkdir as defaultMkdir,
  writeFile as defaultWriteFile,
  readFile as defaultReadFile,
  rm as defaultRm,
} from 'node:fs/promises';
import { join } from 'node:path';
import type {
  AlignmentJobStatus,
  AlignmentJobStatusResponse,
  AlignmentParams,
  AlignmentProgressEvent,
  AlignmentRequest,
} from './types.js';
import { buildCommand } from './command-builder.js';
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
export interface JobManagerIO {
  readonly spawn: (cmd: string, args: readonly string[], opts: SpawnOptions) => ChildProcess;
  readonly mkdir: typeof defaultMkdir;
  readonly writeFile: typeof defaultWriteFile;
  readonly readFile: typeof defaultReadFile;
  readonly rm: typeof defaultRm;
}

const defaultIO: JobManagerIO = {
  spawn: defaultSpawn,
  mkdir: defaultMkdir,
  writeFile: defaultWriteFile,
  readFile: defaultReadFile,
  rm: defaultRm,
};

export interface JobManagerConfig {
  readonly binaryDir: string;
  readonly workDir: string;
  readonly maxConcurrent: number;
  /** Maximum jobs waiting for a slot; submit() throws QueueFullError beyond it. */
  readonly maxQueued?: number;
  /** Maximum runtime of a job process before it is killed and marked failed. */
  readonly timeoutMs?: number;
  readonly cleanupDelayMs?: number;
  readonly io?: Partial<JobManagerIO>;
}

interface Job {
  readonly id: string;
  readonly params: AlignmentParams;
  /** Sequence files written at submit; content is not kept in memory. */
  readonly sequencePaths: readonly string[];
  readonly jobDir: string;
  status: AlignmentJobStatus;
  progress: string;
  error?: string;
  process?: ChildProcess;
  timer?: ReturnType<typeof setTimeout>;
  slotReleased: boolean;
  readonly listeners: Set<(event: AlignmentProgressEvent) => void>;
}

export class JobManager {
  private readonly config: JobManagerConfig;
  private readonly io: JobManagerIO;
  private readonly jobs = new Map<string, Job>();
  private runningCount = 0;
  private readonly queue: string[] = [];
  private readonly cleanupDelayMs: number;
  private readonly maxQueued: number;
  private readonly timeoutMs: number;
  /** Reserved slots not yet a queued or running job (uploads in progress, dir being written). */
  private readonly inFlight = new InFlightSubmissions();

  constructor(config: JobManagerConfig) {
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
  async submit(request: AlignmentRequest, reservation?: Reservation): Promise<string> {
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

  private async createJob(request: AlignmentRequest): Promise<string> {
    const jobId = randomUUID();
    const jobDir = join(this.config.workDir, jobId);
    const sequencePaths = request.sequences.map((seq, i) =>
      join(jobDir, `seq_${i}_${sanitizeFilename(seq.name)}`),
    );
    try {
      await this.io.mkdir(jobDir, { recursive: true });
      await settleAll(
        request.sequences.map((seq, i) => this.io.writeFile(sequencePaths[i]!, seq.content, 'utf-8')),
      );
    } catch (err) {
      await this.io.rm(jobDir, { recursive: true, force: true }).catch(() => undefined);
      throw err;
    }

    const job: Job = {
      id: jobId,
      params: request.params,
      sequencePaths,
      jobDir,
      status: 'queued',
      progress: '',
      slotReleased: false,
      listeners: new Set(),
    };
    this.jobs.set(jobId, job);

    if (this.runningCount < this.config.maxConcurrent) {
      await this.startJob(job);
    } else {
      this.queue.push(jobId);
    }

    return jobId;
  }

  getStatus(jobId: string): AlignmentJobStatusResponse | undefined {
    const job = this.jobs.get(jobId);
    if (!job) return undefined;
    return {
      jobId: job.id,
      status: job.status,
      progress: job.progress || undefined,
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

    // Remove from queue if still queued
    const queueIdx = this.queue.indexOf(jobId);
    if (queueIdx >= 0) {
      this.queue.splice(queueIdx, 1); // Intentional mutation of internal queue
      this.scheduleCleanup(job.id);
    }

    job.status = 'cancelled';
    this.broadcast(job, { jobId, type: 'cancelled' });
    return true;
  }

  async getResult(jobId: string): Promise<string | undefined> {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== 'completed') return undefined;

    const outputPath = join(job.jobDir, 'output.xmfa');
    try {
      return await this.io.readFile(outputPath, 'utf-8') as string;
    } catch {
      return undefined;
    }
  }

  addProgressListener(
    jobId: string,
    listener: (event: AlignmentProgressEvent) => void,
  ): boolean {
    const job = this.jobs.get(jobId);
    if (!job) return false;
    job.listeners.add(listener);
    return true;
  }

  removeProgressListener(
    jobId: string,
    listener: (event: AlignmentProgressEvent) => void,
  ): void {
    this.jobs.get(jobId)?.listeners.delete(listener);
  }

  async cleanup(jobId: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) return;
    if (job.status === 'running' || job.status === 'queued') return;

    await this.io.rm(job.jobDir, { recursive: true, force: true });
    this.jobs.delete(jobId);
  }

  private async startJob(job: Job): Promise<void> {
    this.runningCount++;
    job.slotReleased = false;
    job.status = 'running';

    try {
      const outputPath = join(job.jobDir, 'output.xmfa');
      const cmd = buildCommand(
        this.config.binaryDir,
        job.params,
        outputPath,
        job.sequencePaths,
      );

      const [binary, ...args] = cmd;
      if (!binary) throw new Error('Empty command from buildCommand');
      const proc = this.io.spawn(binary, args, {
        cwd: job.jobDir,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      job.process = proc;
      job.timer = setTimeout(() => this.timeOut(job), this.timeoutMs);
      job.timer.unref?.();

      proc.stdout?.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf-8').trim();
        if (text) {
          job.progress = text;
          this.broadcast(job, { jobId: job.id, type: 'progress', message: text });
        }
      });

      proc.stderr?.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf-8').trim();
        if (text) {
          job.progress = text;
          this.broadcast(job, { jobId: job.id, type: 'progress', message: text });
        }
      });

      proc.on('close', (code) => {
        clearTimeout(job.timer);
        this.releaseRunningSlot(job);

        if (job.status !== 'running') {
          // Cancelled or timed out — already handled
        } else if (code === 0) {
          job.status = 'completed';
          this.broadcast(job, { jobId: job.id, type: 'completed' });
        } else {
          job.status = 'failed';
          job.error = `Process exited with code ${code}`;
          this.broadcast(job, {
            jobId: job.id,
            type: 'failed',
            message: job.error,
          });
        }

        this.processQueue();
        this.scheduleCleanup(job.id);
      });

      proc.on('error', (err) => {
        clearTimeout(job.timer);
        this.releaseRunningSlot(job);
        if (job.status === 'running') {
          job.status = 'failed';
          job.error = err.message;
          this.broadcast(job, {
            jobId: job.id,
            type: 'failed',
            message: err.message,
          });
        }
        this.processQueue();
        this.scheduleCleanup(job.id);
      });
    } catch (err) {
      this.releaseRunningSlot(job);
      job.status = 'failed';
      job.error = err instanceof Error ? err.message : String(err);
      this.broadcast(job, {
        jobId: job.id,
        type: 'failed',
        message: job.error,
      });
      this.processQueue();
      this.scheduleCleanup(job.id);
    }
  }

  /** Mark a still-running job failed and kill it; its close handler releases the slot. */
  private timeOut(job: Job): void {
    if (job.status !== 'running' || !job.process) return;
    job.status = 'failed';
    job.error = TIMEOUT_ERROR;
    this.broadcast(job, { jobId: job.id, type: 'failed', message: job.error });
    killWithGrace(job.process);
  }

  private processQueue(): void {
    while (this.runningCount < this.config.maxConcurrent && this.queue.length > 0) {
      const nextId = this.queue.shift()!;
      const nextJob = this.jobs.get(nextId);
      if (nextJob && nextJob.status === 'queued') {
        void this.startJob(nextJob);
      }
    }
  }

  private broadcast(job: Job, event: AlignmentProgressEvent): void {
    for (const listener of job.listeners) {
      try {
        listener(event);
      } catch {
        // Listener threw — swallow to avoid breaking other listeners
      }
    }
  }

  private releaseRunningSlot(job: Job): void {
    if (job.slotReleased) {
      return;
    }
    job.slotReleased = true;
    this.runningCount = Math.max(0, this.runningCount - 1);
  }

  private scheduleCleanup(jobId: string): void {
    if (this.cleanupDelayMs < 0) {
      return;
    }

    const timer = setTimeout(() => {
      void this.cleanup(jobId).catch(() => {
        // Ignore cleanup failures; they are non-fatal and may be retried manually.
      });
    }, this.cleanupDelayMs);

    timer.unref?.();
  }
}

/** Sanitize a filename to prevent path traversal */
function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}
