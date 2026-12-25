import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { ReorderJobManager, type ReorderJobManagerIO } from './job-manager.js';
import { QueueFullError } from '../job-limits.js';
import type { ReorderRequest } from './types.js';

function createMockProcess(): EventEmitter & {
  stdout: EventEmitter;
  stderr: EventEmitter;
  killed: boolean;
  kill: ReturnType<typeof vi.fn>;
} {
  const proc = new EventEmitter() as EventEmitter & {
    stdout: EventEmitter;
    stderr: EventEmitter;
    killed: boolean;
    kill: ReturnType<typeof vi.fn>;
  };
  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();
  proc.killed = false;
  proc.kill = vi.fn(() => {
    proc.killed = true;
  });
  return proc;
}

function createMockIO() {
  return {
    spawn: vi.fn(),
    mkdir: vi.fn(async () => undefined) as unknown as ReorderJobManagerIO['mkdir'],
    writeFile: vi.fn(async () => undefined) as unknown as ReorderJobManagerIO['writeFile'],
    readFile: vi.fn(async () => '') as unknown as ReorderJobManagerIO['readFile'],
    readdir: vi.fn(async () => [] as string[]) as unknown as ReorderJobManagerIO['readdir'],
    rm: vi.fn(async () => undefined) as unknown as ReorderJobManagerIO['rm'],
  };
}

const validRequest: ReorderRequest = {
  reference: { name: 'ref.fasta', content: '>ref\nATCG', format: 'fasta' },
  draft: { name: 'draft.fasta', content: '>draft\nGCTA', format: 'fasta' },
  maxIterations: 15,
};

let manager: ReorderJobManager;
let io: ReturnType<typeof createMockIO>;

beforeEach(() => {
  io = createMockIO();
  manager = new ReorderJobManager({
    jarPath: '/opt/mauve/Mauve.jar',
    workDir: '/tmp/reorder-test-jobs',
    maxConcurrent: 2,
    cleanupDelayMs: -1,
    io,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ReorderJobManager.submit', () => {
  it('returns a UUID-shaped job ID', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);

    expect(jobId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it('starts job immediately when below max concurrency', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);
    const status = manager.getStatus(jobId);

    expect(status?.status).toBe('running');
    expect(io.spawn).toHaveBeenCalledTimes(1);
  });

  it('queues job when at max concurrency', async () => {
    const proc1 = createMockProcess();
    const proc2 = createMockProcess();
    io.spawn.mockReturnValueOnce(proc1 as never).mockReturnValueOnce(proc2 as never);

    await manager.submit(validRequest);
    await manager.submit(validRequest);
    const thirdId = await manager.submit(validRequest);

    expect(io.spawn).toHaveBeenCalledTimes(2);
    expect(manager.getStatus(thirdId)?.status).toBe('queued');
  });

  it('clamps maxIterations to 1–100', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const id1 = await manager.submit({ ...validRequest, maxIterations: 0 });
    const id2 = await manager.submit({ ...validRequest, maxIterations: 999 });

    expect(manager.getStatus(id1)?.maxIterations).toBe(1);
    expect(manager.getStatus(id2)?.maxIterations).toBe(100);
  });

  it('uses default 15 iterations when maxIterations is not provided', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit({ reference: validRequest.reference, draft: validRequest.draft });

    expect(manager.getStatus(jobId)?.maxIterations).toBe(15);
  });
});

describe('ReorderJobManager — job lifecycle', () => {
  it('marks job completed on process exit code 0', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);
    mockProc.emit('close', 0);

    expect(manager.getStatus(jobId)?.status).toBe('completed');
  });

  it('marks job failed on non-zero exit code', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);
    mockProc.emit('close', 1);

    const status = manager.getStatus(jobId);
    expect(status?.status).toBe('failed');
    expect(status?.error).toBe('Process exited with code 1');
  });

  it('marks job failed on process spawn error', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);
    mockProc.emit('error', new Error('ENOENT: java not found'));

    const status = manager.getStatus(jobId);
    expect(status?.status).toBe('failed');
    expect(status?.error).toBe('ENOENT: java not found');
  });

  it('dequeues next job after completion', async () => {
    const proc1 = createMockProcess();
    const proc2 = createMockProcess();
    io.spawn.mockReturnValueOnce(proc1 as never).mockReturnValueOnce(proc2 as never);

    const manager2 = new ReorderJobManager({
      jarPath: '/opt/mauve/Mauve.jar',
      workDir: '/tmp/reorder-test-jobs',
      maxConcurrent: 1,
      cleanupDelayMs: -1,
      io,
    });

    const id1 = await manager2.submit(validRequest);
    const id2 = await manager2.submit(validRequest);

    expect(manager2.getStatus(id2)?.status).toBe('queued');
    proc1.emit('close', 0);

    expect(manager2.getStatus(id1)?.status).toBe('completed');
    expect(manager2.getStatus(id2)?.status).toBe('running');
  });
});

describe('ReorderJobManager — iteration tracking', () => {
  it('starts at iteration 0', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);

    expect(manager.getStatus(jobId)?.iteration).toBe(0);
  });

  it('updates iteration when stdout emits "C: N" pattern', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);
    mockProc.stdout.emit('data', Buffer.from('C: 3\n'));

    expect(manager.getStatus(jobId)?.iteration).toBe(3);
  });

  it('updates iteration from stderr as well', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);
    mockProc.stderr.emit('data', Buffer.from('C: 2\n'));

    expect(manager.getStatus(jobId)?.iteration).toBe(2);
  });

  it('ignores non-matching stdout lines', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);
    mockProc.stdout.emit('data', Buffer.from('Starting alignment...\n'));

    expect(manager.getStatus(jobId)?.iteration).toBe(0);
  });
});

describe('ReorderJobManager.cancel', () => {
  it('returns false for unknown job', () => {
    expect(manager.cancel('nonexistent')).toBe(false);
  });

  it('cancels a running job and sends SIGTERM', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);
    const result = manager.cancel(jobId);

    expect(result).toBe(true);
    expect(mockProc.kill).toHaveBeenCalledWith('SIGTERM');
    expect(manager.getStatus(jobId)?.status).toBe('cancelled');
  });

  it('returns false for completed job', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);
    mockProc.emit('close', 0);

    expect(manager.cancel(jobId)).toBe(false);
  });
});

describe('ReorderJobManager.getResult', () => {
  it('returns undefined for an incomplete job', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);

    expect(await manager.getResult(jobId)).toBeUndefined();
  });

  it('returns undefined for an unknown job', async () => {
    expect(await manager.getResult('nonexistent')).toBeUndefined();
  });

  it('returns sequence and contigsTab for a completed job', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    (io.readdir as ReturnType<typeof vi.fn>).mockResolvedValue(['draft_contigs.tab', 'draft.fasta', 'alignment3']);
    (io.readFile as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce('>draft_reordered\nGCTA')
      .mockResolvedValueOnce('tab-content');

    const jobId = await manager.submit(validRequest);
    mockProc.stdout.emit('data', Buffer.from('C: 3\n'));
    mockProc.emit('close', 0);

    const result = await manager.getResult(jobId);
    expect(result?.sequence).toBe('>draft_reordered\nGCTA');
    expect(result?.contigsTab).toBe('tab-content');
  });
});

describe('ReorderJobManager limits', () => {
  function limitedManager(): ReorderJobManager {
    return new ReorderJobManager({
      jarPath: '/opt/mauve/Mauve.jar',
      workDir: '/tmp/reorder-test-jobs',
      maxConcurrent: 1,
      maxQueued: 1,
      timeoutMs: 1000,
      cleanupDelayMs: -1,
      io,
    });
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it('rejects with QueueFullError without creating a job dir when the queue is full', async () => {
    const m = limitedManager();
    io.spawn.mockReturnValue(createMockProcess() as never);
    await m.submit(validRequest); // running
    await m.submit(validRequest); // queued
    vi.mocked(io.mkdir).mockClear();

    await expect(m.submit(validRequest)).rejects.toBeInstanceOf(QueueFullError);
    expect(io.mkdir).not.toHaveBeenCalled();
  });

  it('kills a job that exceeds the time limit, fails it and starts the next one', async () => {
    vi.useFakeTimers();
    const m = limitedManager();
    const first = createMockProcess();
    const second = createMockProcess();
    io.spawn.mockReturnValueOnce(first as never).mockReturnValueOnce(second as never);
    const id1 = await m.submit(validRequest);
    const id2 = await m.submit(validRequest);

    vi.advanceTimersByTime(1000);
    expect(first.kill).toHaveBeenCalledWith('SIGTERM');
    expect(m.getStatus(id1)).toMatchObject({ status: 'failed', error: 'Job exceeded time limit' });
    expect(m.getStatus(id2)?.status).toBe('queued');

    vi.advanceTimersByTime(5000);
    expect(first.kill).toHaveBeenCalledWith('SIGKILL');

    first.emit('close', null);
    await vi.advanceTimersByTimeAsync(0);
    expect(m.getStatus(id1)).toMatchObject({ status: 'failed', error: 'Job exceeded time limit' });
    expect(m.getStatus(id2)?.status).toBe('running');
    expect(io.spawn).toHaveBeenCalledTimes(2);
  });

  it('clears the timer when the job completes normally', async () => {
    vi.useFakeTimers();
    const m = limitedManager();
    const proc = createMockProcess();
    io.spawn.mockReturnValue(proc as never);
    const id = await m.submit(validRequest);

    proc.emit('close', 0);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(10_000);

    expect(proc.kill).not.toHaveBeenCalled();
    expect(m.getStatus(id)?.status).toBe('completed');
  });
});

describe('ReorderJobManager — sequence files written at submit', () => {
  function queueOnlyManager(maxQueued = 1): ReorderJobManager {
    // maxConcurrent 0 keeps every job queued, so no process is spawned
    return new ReorderJobManager({ jarPath: '/opt/mauve/Mauve.jar', workDir: '/tmp/reorder-test-jobs', maxConcurrent: 0, maxQueued, cleanupDelayMs: -1, io });
  }

  it('writes the files at submit and keeps no sequence content on the job', async () => {
    const queued = queueOnlyManager();
    await queued.submit(validRequest);

    expect(vi.mocked(io.writeFile).mock.calls.map((c) => c[1])).toEqual(
      expect.arrayContaining(['>ref\nATCG', '>draft\nGCTA']),
    );
    const jobs = [...(queued as unknown as { jobs: Map<string, unknown> }).jobs.values()];
    for (const content of ['>ref\nATCG', '>draft\nGCTA']) {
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
