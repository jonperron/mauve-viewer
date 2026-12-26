import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { basename } from 'node:path';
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

/** Read job IDs from mkdir calls, in submission order. */
function jobId(index: number): string {
  return basename(vi.mocked(io.mkdir).mock.calls[index]![0] as string);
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
});

describe('ScoringJobManager — sequence files written at submit', () => {
  function queueOnlyManager(maxQueued = 1): ScoringJobManager {
    // maxConcurrent 0 keeps every job queued, so no process is spawned
    return new ScoringJobManager({ binaryDir: '/usr/local/bin', workDir: '/tmp/scoring-test-jobs', maxConcurrent: 0, maxQueued, cleanupDelayMs: -1, io });
  }

  it('writes the files at submit and keeps no sequence content on the job', async () => {
    const queued = queueOnlyManager();
    await queued.submit(validRequest);

    expect(vi.mocked(io.writeFile).mock.calls.map((c) => c[1])).toEqual(
      expect.arrayContaining(['>ref\nATCG', '>c1\nGCTA']),
    );
    const jobs = [...(queued as unknown as { jobs: Map<string, unknown> }).jobs.values()];
    for (const content of ['>ref\nATCG', '>c1\nGCTA']) {
      expect(JSON.stringify(jobs)).not.toContain(JSON.stringify(content).slice(1, -1));
    }
  });

  it('removes the job dir and frees the slot when writing fails', async () => {
    const queued = queueOnlyManager();
    vi.mocked(io.writeFile).mockRejectedValueOnce(new Error('disk full'));

    await expect(queued.submit(validRequest)).rejects.toThrow('disk full');
    const jobDir = vi.mocked(io.mkdir).mock.calls[0]![0];
    expect(io.rm).toHaveBeenCalledWith(jobDir, { recursive: true, force: true });
    expect(queued.isFull()).toBe(false);
  });

  it('reports isFull once running + queued reaches the limit', async () => {
    const queued = queueOnlyManager();
    expect(queued.isFull()).toBe(false);
    await queued.submit(validRequest);
    expect(queued.isFull()).toBe(true);
    await expect(queued.submit(validRequest)).rejects.toBeInstanceOf(QueueFullError);
  });

  it('consumes a passed reservation instead of counting the job twice', async () => {
    const queued = queueOnlyManager(2);
    const reservation = queued.reserve()!;
    await queued.submit(validRequest, reservation);

    // one queued job out of two slots; a still-held reservation would make it full
    expect(queued.isFull()).toBe(false);
    reservation.release(); // already released by submit: must not free a second slot
    expect(queued.reserve()).toBeDefined();
    expect(queued.isFull()).toBe(true);
  });

  it('releases the reservation when writing fails', async () => {
    const queued = queueOnlyManager();
    vi.mocked(io.writeFile).mockRejectedValueOnce(new Error('disk full'));
    const reservation = queued.reserve()!;

    await expect(queued.submit(validRequest, reservation)).rejects.toThrow('disk full');
    expect(queued.isFull()).toBe(false);
  });

  it('removes the job dir only after every write has settled', async () => {
    const queued = queueOnlyManager();
    let finishSlowWrite!: () => void;
    vi.mocked(io.writeFile)
      .mockRejectedValueOnce(new Error('disk full'))
      .mockImplementationOnce(() => new Promise<void>((resolve) => { finishSlowWrite = resolve; }));

    const submitted = queued.submit(validRequest);
    await vi.waitFor(() => expect(finishSlowWrite).toBeDefined());
    await Promise.resolve();
    expect(io.rm).not.toHaveBeenCalled();

    finishSlowWrite();
    await expect(submitted).rejects.toThrow('disk full');
    expect(io.rm).toHaveBeenCalledTimes(1);
  });
});

describe('ScoringJobManager.submit — returns before the job ends', () => {
  it('resolves with the job ID while the process is still running', async () => {
    io.spawn.mockReturnValue(createMockProcess() as never);

    const id = await manager.submit(validRequest);

    expect(manager.getStatus(id)?.status).toBe('running');
  });
});
