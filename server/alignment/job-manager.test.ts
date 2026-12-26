import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { JobManager, type JobManagerIO } from './job-manager.js';
import { QueueFullError } from '../job-limits.js';
import type { AlignmentRequest, AlignmentProgressEvent } from './types.js';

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
    mkdir: vi.fn(async () => undefined) as unknown as JobManagerIO['mkdir'],
    writeFile: vi.fn(async () => undefined) as unknown as JobManagerIO['writeFile'],
    readFile: vi.fn(async () => '') as unknown as JobManagerIO['readFile'],
    rm: vi.fn(async () => undefined) as unknown as JobManagerIO['rm'],
  };
}

const validRequest: AlignmentRequest = {
  sequences: [
    { name: 'genome1.fasta', content: '>g1\nATCG', format: 'fasta' },
    { name: 'genome2.fasta', content: '>g2\nGCTA', format: 'fasta' },
  ],
  params: {
    algorithm: 'progressiveMauve',
    seedWeight: 'auto',
    collinear: false,
    fullAlignment: true,
    seedFamilies: false,
    iterativeRefinement: true,
    sumOfPairsScoring: true,
  },
};

let manager: JobManager;
let io: ReturnType<typeof createMockIO>;

beforeEach(() => {
  io = createMockIO();
  manager = new JobManager({
    binaryDir: '/usr/local/bin',
    workDir: '/tmp/mauve-test-jobs',
    maxConcurrent: 2,
    cleanupDelayMs: -1,
    io,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('JobManager.submit', () => {
  it('returns a unique job ID', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);

    expect(jobId).toMatch(/^[0-9a-f-]+$/);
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
    const proc3 = createMockProcess();
    io.spawn
      .mockReturnValueOnce(proc1 as never)
      .mockReturnValueOnce(proc2 as never)
      .mockReturnValueOnce(proc3 as never);

    await manager.submit(validRequest);
    await manager.submit(validRequest);
    const thirdId = await manager.submit(validRequest);

    expect(io.spawn).toHaveBeenCalledTimes(2);
    expect(manager.getStatus(thirdId)?.status).toBe('queued');
  });
});

describe('JobManager — job lifecycle', () => {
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
    mockProc.emit('error', new Error('ENOENT: binary not found'));

    const status = manager.getStatus(jobId);
    expect(status?.status).toBe('failed');
    expect(status?.error).toBe('ENOENT: binary not found');
  });
});

describe('JobManager — progress broadcasting', () => {
  it('broadcasts stdout progress to listeners', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const events: AlignmentProgressEvent[] = [];
    const jobId = await manager.submit(validRequest);
    manager.addProgressListener(jobId, (e) => events.push(e));

    mockProc.stdout.emit('data', Buffer.from('Anchoring...'));

    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('progress');
    expect(events[0]?.message).toBe('Anchoring...');
  });

  it('broadcasts stderr progress to listeners', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const events: AlignmentProgressEvent[] = [];
    const jobId = await manager.submit(validRequest);
    manager.addProgressListener(jobId, (e) => events.push(e));

    mockProc.stderr.emit('data', Buffer.from('Warning: low seed weight'));

    expect(events).toHaveLength(1);
    expect(events[0]?.message).toBe('Warning: low seed weight');
  });

  it('broadcasts completed event', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const events: AlignmentProgressEvent[] = [];
    const jobId = await manager.submit(validRequest);
    manager.addProgressListener(jobId, (e) => events.push(e));

    mockProc.emit('close', 0);

    expect(events.some((e) => e.type === 'completed')).toBe(true);
  });

  it('broadcasts failed event', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const events: AlignmentProgressEvent[] = [];
    const jobId = await manager.submit(validRequest);
    manager.addProgressListener(jobId, (e) => events.push(e));

    mockProc.emit('close', 1);

    expect(events.some((e) => e.type === 'failed')).toBe(true);
  });

  it('removes listener', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const events: AlignmentProgressEvent[] = [];
    const jobId = await manager.submit(validRequest);
    const listener = (e: AlignmentProgressEvent) => events.push(e);

    manager.addProgressListener(jobId, listener);
    manager.removeProgressListener(jobId, listener);

    mockProc.stdout.emit('data', Buffer.from('data'));
    expect(events).toHaveLength(0);
  });

  it('returns false when adding listener for unknown job', () => {
    expect(manager.addProgressListener('nonexistent', vi.fn())).toBe(false);
  });
});

describe('JobManager.cancel', () => {
  it('kills a running process', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);
    const result = manager.cancel(jobId);

    expect(result).toBe(true);
    expect(mockProc.kill).toHaveBeenCalledWith('SIGTERM');
    expect(manager.getStatus(jobId)?.status).toBe('cancelled');
  });

  it('broadcasts cancelled event', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const events: AlignmentProgressEvent[] = [];
    const jobId = await manager.submit(validRequest);
    manager.addProgressListener(jobId, (e) => events.push(e));
    manager.cancel(jobId);

    expect(events.some((e) => e.type === 'cancelled')).toBe(true);
  });

  it('returns false for unknown job', () => {
    expect(manager.cancel('nonexistent')).toBe(false);
  });

  it('returns false for completed job', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);
    mockProc.emit('close', 0);

    expect(manager.cancel(jobId)).toBe(false);
  });

  it('starts next queued job after a cancelled running process exits', async () => {
    const managerWithSingleSlot = new JobManager({
      binaryDir: '/usr/local/bin',
      workDir: '/tmp/mauve-test-jobs',
      maxConcurrent: 1,
      cleanupDelayMs: -1,
      io,
    });

    const proc1 = createMockProcess();
    const proc2 = createMockProcess();
    io.spawn
      .mockReturnValueOnce(proc1 as never)
      .mockReturnValueOnce(proc2 as never);

    const firstId = await managerWithSingleSlot.submit(validRequest);
    const secondId = await managerWithSingleSlot.submit(validRequest);

    expect(managerWithSingleSlot.getStatus(secondId)?.status).toBe('queued');

    const cancelled = managerWithSingleSlot.cancel(firstId);

    expect(cancelled).toBe(true);
    expect(managerWithSingleSlot.getStatus(secondId)?.status).toBe('queued');

    proc1.emit('close', 0);

    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(managerWithSingleSlot.getStatus(secondId)?.status).toBe('running');
    expect(io.spawn).toHaveBeenCalledTimes(2);
  });
});

describe('JobManager.getResult', () => {
  it('returns xmfa content for completed job', async () => {
    const xmfa = '#FormatVersion Mauve1\n=';
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);
    (io.readFile as ReturnType<typeof vi.fn>).mockResolvedValue(xmfa);

    const jobId = await manager.submit(validRequest);
    mockProc.emit('close', 0);

    const result = await manager.getResult(jobId);
    expect(result).toBe(xmfa);
  });

  it('returns undefined for non-completed job', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);
    const result = await manager.getResult(jobId);

    expect(result).toBeUndefined();
  });

  it('returns undefined for unknown job', async () => {
    expect(await manager.getResult('nonexistent')).toBeUndefined();
  });

  it('returns undefined when completed job output cannot be read', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);
    (io.readFile as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('ENOENT'));

    const jobId = await manager.submit(validRequest);
    mockProc.emit('close', 0);

    const result = await manager.getResult(jobId);
    expect(result).toBeUndefined();
  });
});

describe('JobManager.cleanup', () => {
  it('removes job directory and deletes job record', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);
    mockProc.emit('close', 0);

    await manager.cleanup(jobId);

    expect(io.rm).toHaveBeenCalled();
    expect(manager.getStatus(jobId)).toBeUndefined();
  });

  it('does nothing for running jobs', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);
    await manager.cleanup(jobId);

    expect(io.rm).not.toHaveBeenCalled();
    expect(manager.getStatus(jobId)).not.toBeUndefined();
  });

  it('does nothing for unknown jobs', async () => {
    await manager.cleanup('nonexistent');
    expect(io.rm).not.toHaveBeenCalled();
  });
});

describe('JobManager — queue processing', () => {
  it('starts queued jobs when running jobs complete', async () => {
    const proc1 = createMockProcess();
    const proc2 = createMockProcess();
    const proc3 = createMockProcess();
    io.spawn
      .mockReturnValueOnce(proc1 as never)
      .mockReturnValueOnce(proc2 as never)
      .mockReturnValueOnce(proc3 as never);

    await manager.submit(validRequest);
    await manager.submit(validRequest);
    const thirdId = await manager.submit(validRequest);

    expect(manager.getStatus(thirdId)?.status).toBe('queued');

    // Complete first job — third should start
    proc1.emit('close', 0);

    // Wait for async startJob to process
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(manager.getStatus(thirdId)?.status).toBe('running');
    expect(io.spawn).toHaveBeenCalledTimes(3);
  });
});

describe('JobManager.getStatus', () => {
  it('returns undefined for unknown job', () => {
    expect(manager.getStatus('nonexistent')).toBeUndefined();
  });

  it('includes progress message', async () => {
    const mockProc = createMockProcess();
    io.spawn.mockReturnValue(mockProc as never);

    const jobId = await manager.submit(validRequest);
    mockProc.stdout.emit('data', Buffer.from('Extending LCBs'));

    const status = manager.getStatus(jobId);
    expect(status?.progress).toBe('Extending LCBs');
  });
});

describe('JobManager limits', () => {
  function limitedManager(): JobManager {
    return new JobManager({
      binaryDir: '/usr/local/bin',
      workDir: '/tmp/mauve-test-jobs',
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

  it('counts in-flight submissions against the queue limit', async () => {
    const m = limitedManager();
    io.spawn.mockReturnValue(createMockProcess() as never);

    const results = await Promise.allSettled([
      m.submit(validRequest),
      m.submit(validRequest),
      m.submit(validRequest),
    ]);

    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled', 'rejected']);
  });

  it('kills a job that exceeds the time limit, fails it and starts the next one', async () => {
    vi.useFakeTimers();
    const m = limitedManager();
    const first = createMockProcess();
    const second = createMockProcess();
    io.spawn.mockReturnValueOnce(first as never).mockReturnValueOnce(second as never);
    const id1 = await m.submit(validRequest);
    const id2 = await m.submit(validRequest);
    const events: AlignmentProgressEvent[] = [];
    m.addProgressListener(id1, (e) => events.push(e));

    vi.advanceTimersByTime(1000);
    expect(first.kill).toHaveBeenCalledWith('SIGTERM');
    expect(m.getStatus(id1)).toMatchObject({ status: 'failed', error: 'Job exceeded time limit' });
    expect(events).toEqual([{ jobId: id1, type: 'failed', message: 'Job exceeded time limit' }]);
    expect(m.getStatus(id2)?.status).toBe('queued'); // slot held until the process is gone

    vi.advanceTimersByTime(5000);
    expect(first.kill).toHaveBeenCalledWith('SIGKILL');

    first.emit('close', null);
    await vi.advanceTimersByTimeAsync(0);
    expect(m.getStatus(id1)?.status).toBe('failed');
    expect(events).toHaveLength(1);
    expect(m.getStatus(id2)?.status).toBe('running');
    expect(io.spawn).toHaveBeenCalledTimes(2);
  });

  it('does not SIGKILL when the process exits after SIGTERM', async () => {
    vi.useFakeTimers();
    const m = limitedManager();
    const proc = createMockProcess();
    io.spawn.mockReturnValue(proc as never);
    await m.submit(validRequest);

    vi.advanceTimersByTime(1000);
    proc.emit('close', null);
    vi.advanceTimersByTime(10_000);

    expect(proc.kill).toHaveBeenCalledTimes(1);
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

  it('clears the timer when the job is cancelled', async () => {
    vi.useFakeTimers();
    const m = limitedManager();
    const proc = createMockProcess();
    io.spawn.mockReturnValue(proc as never);
    const id = await m.submit(validRequest);

    m.cancel(id);
    expect(vi.getTimerCount()).toBe(0);
    proc.emit('close', null);

    expect(m.getStatus(id)?.status).toBe('cancelled');
  });
});

describe('JobManager — sequence files written at submit', () => {
  function queueOnlyManager(maxQueued = 1): JobManager {
    // maxConcurrent 0 keeps every job queued, so no process is spawned
    return new JobManager({ binaryDir: '/usr/local/bin', workDir: '/tmp/mauve-test-jobs', maxConcurrent: 0, maxQueued, cleanupDelayMs: -1, io });
  }

  it('writes the files at submit and keeps no sequence content on the job', async () => {
    const queued = queueOnlyManager();
    await queued.submit(validRequest);

    expect(vi.mocked(io.writeFile).mock.calls.map((c) => c[1])).toEqual(
      expect.arrayContaining(['>g1\nATCG', '>g2\nGCTA']),
    );
    const jobs = [...(queued as unknown as { jobs: Map<string, unknown> }).jobs.values()];
    for (const content of ['>g1\nATCG', '>g2\nGCTA']) {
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
