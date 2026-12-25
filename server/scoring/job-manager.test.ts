import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { basename, dirname } from 'node:path';
import { ScoringJobManager, type ScoringJobManagerIO } from './job-manager.js';
import { QueueFullError } from '../job-limits.js';
import type { ScoringRequest } from './types.js';

function createMockProcess(): EventEmitter & { kill: ReturnType<typeof vi.fn> } {
  const proc = new EventEmitter() as EventEmitter & { kill: ReturnType<typeof vi.fn> };
  proc.kill = vi.fn();
  return proc;
}

function createMockIO() {
  return {
    spawn: vi.fn(),
    mkdir: vi.fn(async () => undefined) as unknown as ScoringJobManagerIO['mkdir'],
    writeFile: vi.fn(async () => undefined) as unknown as ScoringJobManagerIO['writeFile'],
    readFile: vi.fn(async () => '') as unknown as ScoringJobManagerIO['readFile'],
    rm: vi.fn(async () => undefined) as unknown as ScoringJobManagerIO['rm'],
  };
}

const validRequest = {
  reference: { name: 'ref.fasta', content: '>ref\nATCG', format: 'fasta' },
  assembly: { name: 'asm.fasta', content: '>c1\nGCTA', format: 'fasta' },
} as ScoringRequest;

let io: ReturnType<typeof createMockIO>;
let manager: ScoringJobManager;

/** submit() resolves only once a started job finishes, so read job IDs from mkdir calls. */
function jobId(index: number): string {
  return basename(vi.mocked(io.mkdir).mock.calls[index]![0] as string);
}

/** Job ID of the n-th writeFile call (written files live in <workDir>/<jobId>/). */
function jobIdOf(callIndex: number): string {
  return basename(dirname(vi.mocked(io.writeFile).mock.calls[callIndex]![0] as string));
}

beforeEach(() => {
  vi.useFakeTimers();
  io = createMockIO();
  manager = new ScoringJobManager({
    binaryDir: '/usr/local/bin',
    workDir: '/tmp/scoring-test-jobs',
    maxConcurrent: 1,
    maxQueued: 1,
    timeoutMs: 1000,
    cleanupDelayMs: -1,
    io,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('ScoringJobManager limits', () => {
  it('rejects with QueueFullError without creating a job dir when the queue is full', async () => {
    io.spawn.mockReturnValue(createMockProcess() as never);
    void manager.submit(validRequest); // running
    await manager.submit(validRequest); // queued
    vi.mocked(io.mkdir).mockClear();

    await expect(manager.submit(validRequest)).rejects.toBeInstanceOf(QueueFullError);
    expect(io.mkdir).not.toHaveBeenCalled();
  });

  it('counts in-flight submissions against the queue limit', async () => {
    io.spawn.mockReturnValue(createMockProcess() as never);

    const pending = [
      manager.submit(validRequest),
      manager.submit(validRequest),
      manager.submit(validRequest),
    ];

    await expect(pending[2]).rejects.toBeInstanceOf(QueueFullError);
    await expect(pending[1]).resolves.toEqual(expect.any(String));
    expect(io.mkdir).toHaveBeenCalledTimes(2);
  });

  it('kills a job that exceeds the time limit, fails it and starts the next one', async () => {
    const first = createMockProcess();
    const second = createMockProcess();
    io.spawn.mockReturnValueOnce(first as never).mockReturnValueOnce(second as never);
    const firstDone = manager.submit(validRequest);
    await manager.submit(validRequest);
    await vi.advanceTimersByTimeAsync(0); // let the first job reach spawn
    const [id1, id2] = [jobId(0), jobId(1)];

    vi.advanceTimersByTime(1000);
    expect(first.kill).toHaveBeenCalledWith('SIGTERM');
    expect(manager.getStatus(id1)).toMatchObject({
      status: 'failed',
      error: 'Job exceeded time limit',
    });
    expect(manager.getStatus(id2)?.status).toBe('queued');

    vi.advanceTimersByTime(5000);
    expect(first.kill).toHaveBeenCalledWith('SIGKILL');

    first.emit('close', null);
    await firstDone;
    await vi.advanceTimersByTimeAsync(0);
    expect(manager.getStatus(id1)?.status).toBe('failed');
    expect(manager.getStatus(id2)?.status).toBe('running');
    expect(io.spawn).toHaveBeenCalledTimes(2);
  });

  it('clears the timer when the job completes normally', async () => {
    const proc = createMockProcess();
    io.spawn.mockReturnValue(proc as never);
    const done = manager.submit(validRequest);
    await vi.advanceTimersByTimeAsync(0);

    proc.emit('close', 0);
    await done;
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(10_000);

    expect(proc.kill).not.toHaveBeenCalled();
    expect(manager.getStatus(jobId(0))?.status).toBe('completed');
  });

  it('escalates to SIGKILL when a cancelled process ignores SIGTERM, then starts the next job', async () => {
    const m = manager;
    const first = createMockProcess();
    const second = createMockProcess();
    io.spawn.mockReturnValueOnce(first as never).mockReturnValueOnce(second as never);
    void m.submit(validRequest);
    await vi.advanceTimersByTimeAsync(0);
    const id1 = jobIdOf(0);
    const id2 = await m.submit(validRequest);

    expect(m.cancel(id1)).toBe(true);
    expect(first.kill).toHaveBeenCalledWith('SIGTERM');
    vi.advanceTimersByTime(5000);
    expect(first.kill).toHaveBeenCalledWith('SIGKILL');
    expect(m.getStatus(id2)?.status).toBe('queued'); // slot held until the process is gone

    first.emit('close', null);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(m.getStatus(id1)?.status).toBe('cancelled');
    expect(m.getStatus(id2)?.status).toBe('running');
    expect(io.spawn).toHaveBeenCalledTimes(2);
  });

  it('does not spawn a job cancelled while its inputs are being written', async () => {
    const m = manager;
    let finishWrite!: () => void;
    vi.mocked(io.writeFile).mockImplementationOnce(
      () => new Promise<void>((resolve) => {
        finishWrite = resolve;
      }),
    );
    io.spawn.mockReturnValue(createMockProcess() as never);
    const firstDone = m.submit(validRequest);
    await vi.advanceTimersByTimeAsync(0);
    const id1 = jobIdOf(0);
    const id2 = await m.submit(validRequest);
    expect(m.getStatus(id2)?.status).toBe('queued');

    m.cancel(id1);
    finishWrite();
    await firstDone;
    await vi.advanceTimersByTimeAsync(0);

    expect(io.spawn).toHaveBeenCalledTimes(1); // only the next job
    expect(m.getStatus(id1)?.status).toBe('cancelled');
    expect(m.getStatus(id2)?.status).toBe('running');
  });
});
