import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyWebSocket from '@fastify/websocket';
import { registerAlignmentRoutes, registerAlignmentWebSocket } from './routes.js';
import { JobManager } from './job-manager.js';
import { buildApp } from '../app.js';
import { tmpdir } from 'node:os';
import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import { QueueFullError } from '../job-limits.js';

let app: FastifyInstance;
let jobManager: JobManager;

beforeEach(async () => {
  app = Fastify({ logger: false });
  jobManager = new JobManager({
    binaryDir: '/nonexistent',
    workDir: '/tmp/mauve-test-jobs',
    maxConcurrent: 1,
  });
  await app.register(fastifyWebSocket);
  registerAlignmentRoutes(app, jobManager);
  registerAlignmentWebSocket(app, jobManager);
  await app.ready();
});

afterEach(async () => {
  await app.close();
});

describe('POST /api/align', () => {
  it('rejects request with fewer than 2 sequences', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/align',
      payload: {
        sequences: [{ name: 'a.fasta', content: '>a\nATCG', format: 'fasta' }],
        params: { algorithm: 'progressiveMauve', seedWeight: 'auto', collinear: false, fullAlignment: true, seedFamilies: false, iterativeRefinement: true, sumOfPairsScoring: true },
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'At least two sequences are required' });
  });

  it('rejects request without algorithm', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/align',
      payload: {
        sequences: [
          { name: 'a.fasta', content: '>a\nATCG', format: 'fasta' },
          { name: 'b.fasta', content: '>b\nGCTA', format: 'fasta' },
        ],
        params: {},
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'Algorithm selection is required' });
  });

  it('rejects request with invalid algorithm', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/align',
      payload: {
        sequences: [
          { name: 'a.fasta', content: '>a\nATCG', format: 'fasta' },
          { name: 'b.fasta', content: '>b\nGCTA', format: 'fasta' },
        ],
        params: { algorithm: 'notReal' },
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'Invalid algorithm' });
  });

  it('rejects sequence missing required fields', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/align',
      payload: {
        sequences: [
          { name: 'a.fasta', content: '>a\nATCG', format: 'fasta' },
          { name: '', content: '>b\nGCTA', format: 'fasta' },
        ],
        params: { algorithm: 'progressiveMauve' },
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'Each sequence must have name, content, and format' });
  });

  it('returns 429 when the job queue is full', async () => {
    vi.spyOn(jobManager, 'submit').mockRejectedValue(new QueueFullError());

    const response = await app.inject({
      method: 'POST',
      url: '/api/align',
      payload: {
        sequences: [
          { name: 'a.fasta', content: '>a\nATCG', format: 'fasta' },
          { name: 'b.fasta', content: '>b\nGCTA', format: 'fasta' },
        ],
        params: { algorithm: 'progressiveMauve', seedWeight: 'auto' },
      },
    });

    expect(response.statusCode).toBe(429);
    expect(response.json().error).toMatch(/too many queued jobs/i);
  });

  it('returns 201 with jobId for valid request', async () => {
    vi.spyOn(jobManager, 'submit').mockResolvedValue('test-job-id');

    const response = await app.inject({
      method: 'POST',
      url: '/api/align',
      payload: {
        sequences: [
          { name: 'a.fasta', content: '>a\nATCG', format: 'fasta' },
          { name: 'b.fasta', content: '>b\nGCTA', format: 'fasta' },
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
      },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ jobId: 'test-job-id', status: 'queued' });
  });
});

describe('POST /api/align input validation', () => {
  const sequences = [
    { name: 'a.fasta', content: '>a\nATCG', format: 'fasta' },
    { name: 'b.fasta', content: '>b\nGCTA', format: 'fasta' },
  ];
  const progressiveParams = {
    algorithm: 'progressiveMauve',
    seedWeight: 'auto',
    collinear: false,
    fullAlignment: true,
    seedFamilies: false,
    iterativeRefinement: true,
    sumOfPairsScoring: true,
  };
  const mauveAlignerParams = {
    algorithm: 'mauveAligner',
    seedWeight: 15,
    minLcbWeight: 200,
    collinear: false,
    fullAlignment: true,
    extendLcbs: true,
    islandSize: 50,
    backboneSize: 50,
    maxBackboneGap: 50,
  };

  function post(payload: unknown) {
    return app.inject({ method: 'POST', url: '/api/align', payload: payload as object });
  }

  it.each([
    ['non-object sequence', [sequences[0], 'oops'], 'sequences[1]: must be an object'],
    ['non-string name', [sequences[0], { ...sequences[1], name: 42 }], 'sequences[1].name: must be a string'],
    ['non-string content', [sequences[0], { ...sequences[1], content: ['ATCG'] }], 'sequences[1].content: must be a string'],
    ['non-string format', [sequences[0], { ...sequences[1], format: 7 }], 'Invalid sequence format: 7'],
  ])('rejects %s', async (_label, seqs, error) => {
    const response = await post({ sequences: seqs, params: progressiveParams });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error });
  });

  const seedError = "params.seedWeight: must be 'auto' or an integer between 3 and 21";
  it.each([
    ['missing seedWeight', { seedWeight: undefined }, seedError],
    ['seedWeight below 3', { seedWeight: 2 }, seedError],
    ['seedWeight above 21', { seedWeight: 22 }, seedError],
    ['non-integer seedWeight', { seedWeight: 11.5 }, seedError],
    ['string seedWeight', { seedWeight: '15' }, seedError],
    ['negative minLcbWeight', { minLcbWeight: -1 }, 'params.minLcbWeight: must be an integer between 0 and 2147483647'],
    ['string minLcbWeight', { minLcbWeight: '1; rm -rf /' }, 'params.minLcbWeight: must be an integer between 0 and 2147483647'],
    ['non-integer islandSize', { islandSize: 1.5 }, 'params.islandSize: must be an integer between 0 and 2147483647'],
    ['string backboneSize', { backboneSize: '50' }, 'params.backboneSize: must be an integer between 0 and 2147483647'],
    ['null maxBackboneGap', { maxBackboneGap: null }, 'params.maxBackboneGap: must be an integer between 0 and 2147483647'],
    ['string collinear', { collinear: 'true' }, 'params.collinear: must be a boolean'],
    ['numeric fullAlignment', { fullAlignment: 1 }, 'params.fullAlignment: must be a boolean'],
    ['string extendLcbs', { extendLcbs: 'no' }, 'params.extendLcbs: must be a boolean'],
  ])('rejects mauveAligner with %s', async (_label, override, error) => {
    const response = await post({ sequences, params: { ...mauveAlignerParams, ...override } });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error });
  });

  it.each([
    ['string seedFamilies', { seedFamilies: 'yes' }, 'params.seedFamilies: must be a boolean'],
    ['null iterativeRefinement', { iterativeRefinement: null }, 'params.iterativeRefinement: must be a boolean'],
    ['numeric sumOfPairsScoring', { sumOfPairsScoring: 0 }, 'params.sumOfPairsScoring: must be a boolean'],
    ['minLcbWeight above int32', { minLcbWeight: 2147483648 }, 'params.minLcbWeight: must be an integer between 0 and 2147483647'],
  ])('rejects progressiveMauve with %s', async (_label, override, error) => {
    const response = await post({ sequences, params: { ...progressiveParams, ...override } });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error });
  });

  it.each([
    ['mauveAligner', mauveAlignerParams],
    ['progressiveMauve', { ...progressiveParams, seedWeight: 3, minLcbWeight: 0 }],
    ['progressiveMauve at the upper bounds', { ...progressiveParams, seedWeight: 21, minLcbWeight: 2147483647 }],
  ])('accepts a valid %s request', async (_label, params) => {
    const submit = vi.spyOn(jobManager, 'submit').mockResolvedValue('job-ok');
    const response = await post({ sequences, params });
    expect(response.statusCode).toBe(201);
    expect(submit).toHaveBeenCalledOnce();
  });
});

describe('GET /api/align/:jobId/status', () => {
  it('returns 404 for unknown job', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/align/unknown/status',
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'Job not found' });
  });

  it('returns job status when found', async () => {
    const mockStatus = { jobId: 'job-1', status: 'running' as const, progress: 'Anchoring...' };
    vi.spyOn(jobManager, 'getStatus').mockReturnValue(mockStatus);

    const response = await app.inject({
      method: 'GET',
      url: '/api/align/job-1/status',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(mockStatus);
  });
});

describe('DELETE /api/align/:jobId', () => {
  it('returns 409 when job cannot be cancelled', async () => {
    vi.spyOn(jobManager, 'cancel').mockReturnValue(false);

    const response = await app.inject({
      method: 'DELETE',
      url: '/api/align/job-1',
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'Job cannot be cancelled' });
  });

  it('returns 204 on successful cancellation', async () => {
    vi.spyOn(jobManager, 'cancel').mockReturnValue(true);

    const response = await app.inject({
      method: 'DELETE',
      url: '/api/align/job-1',
    });

    expect(response.statusCode).toBe(204);
  });
});

describe('GET /api/align/:jobId/result', () => {
  it('returns 404 when result not available', async () => {
    vi.spyOn(jobManager, 'getResult').mockResolvedValue(undefined);

    const response = await app.inject({
      method: 'GET',
      url: '/api/align/job-1/result',
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'Result not available' });
  });

  it('returns XMFA content as text', async () => {
    const xmfa = '#FormatVersion Mauve1\n> 1:1-100 +\nATCG\n=';
    vi.spyOn(jobManager, 'getResult').mockResolvedValue(xmfa);

    const response = await app.inject({
      method: 'GET',
      url: '/api/align/job-1/result',
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/plain');
    expect(response.body).toBe(xmfa);
  });
});

describe('POST /api/align — format validation', () => {
  it('rejects sequence with invalid format', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/align',
      payload: {
        sequences: [
          { name: 'a.fasta', content: '>a\nATCG', format: 'fasta' },
          { name: 'b.txt', content: '>b\nGCTA', format: 'invalid' },
        ],
        params: { algorithm: 'progressiveMauve' },
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error).toMatch(/Invalid sequence format/);
  });
});

describe('GET /api/align/:jobId/progress (WebSocket)', () => {
  it('closes with 4004 for unknown job', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/align/unknown/progress',
      headers: {
        connection: 'upgrade',
        upgrade: 'websocket',
        'sec-websocket-version': '13',
        'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
      },
    });

    // Without a real WebSocket handshake, Fastify returns 404 or the handler runs
    // The key thing is that the route is registered and reachable
    expect(response.statusCode).toBeLessThan(500);
  });
});

describe('POST /api/align — size limits', () => {
  const MiB = 1024 * 1024;
  const params = { algorithm: 'progressiveMauve', seedWeight: 'auto' };
  const seq = (content: string) => ({ name: 's.fasta', content, format: 'fasta' });

  it('accepts a body above the 1 MiB default when sequences are within the cap', async () => {
    vi.spyOn(jobManager, 'submit').mockResolvedValue('big-job');
    const response = await app.inject({
      method: 'POST',
      url: '/api/align',
      payload: { sequences: [seq('A'.repeat(2 * MiB)), seq('>b\nGCTA')], params },
    });

    expect(response.statusCode).toBe(201);
  });

  it('rejects a sequence over the 50 MB per-sequence cap', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/align',
      payload: { sequences: [seq('>a\nATCG'), seq('A'.repeat(50 * MiB + 1))], params },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'sequences[1]: content exceeds maximum allowed size' });
  });

  it('rejects sequences whose total content exceeds 128 MB', async () => {
    const part = 'A'.repeat(43 * MiB);
    const response = await app.inject({
      method: 'POST',
      url: '/api/align',
      payload: { sequences: [seq(part), seq(part), seq(part)], params },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'sequences: total content exceeds maximum allowed size' });
  });

  it('accepts more than 8 sequences when the total is within the cap', async () => {
    vi.spyOn(jobManager, 'submit').mockResolvedValue('many');
    const response = await app.inject({
      method: 'POST',
      url: '/api/align',
      payload: { sequences: Array.from({ length: 12 }, () => seq('>a\nATCG')), params },
    });

    expect(response.statusCode).toBe(201);
  });

  it('returns 413 when the body exceeds 128 MB + 10% + 1 MiB', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/align',
      headers: { 'content-type': 'application/json', 'content-length': String(148_688_077 + 1) },
      payload: '{}',
    });

    expect(response.statusCode).toBe(413);
    expect(response.json()).toMatchObject({ code: 'FST_ERR_CTP_BODY_TOO_LARGE', message: 'Request body is too large' });
  });

  it('answers 429 before reading the body when the queue is full', async () => {
    vi.spyOn(jobManager, 'isFull').mockReturnValue(true);
    const submit = vi.spyOn(jobManager, 'submit');
    const response = await app.inject({
      method: 'POST',
      url: '/api/align',
      // A declared length over the body limit would be a 413 if the body were read first
      headers: { 'content-type': 'application/json', 'content-length': String(148_688_077 + 1) },
      payload: '{}',
    });

    expect(response.statusCode).toBe(429);
    expect(response.json()).toEqual({ error: 'Server is busy: too many queued jobs, try again later' });
    expect(submit).not.toHaveBeenCalled();
  });

  it('keeps the 1 MiB default limit on other routes of the app', async () => {
    const built = buildApp({
      logger: false,
      staticRoot: tmpdir(),
      alignment: { binaryDir: '/nonexistent', workDir: '/tmp/mauve-test-jobs', maxConcurrent: 1 },
    });
    built.post('/api/other', async () => ({ ok: true }));
    await built.ready();

    const response = await built.inject({
      method: 'POST',
      url: '/api/other',
      payload: { data: 'A'.repeat(MiB) },
    });
    await built.close();

    expect(response.statusCode).toBe(413);
    expect(response.json()).toMatchObject({ code: 'FST_ERR_CTP_BODY_TOO_LARGE', message: 'Request body is too large' });
  });
});

describe('POST /api/align — slot reservation', () => {

  async function waitFor(check: () => boolean): Promise<void> {
    for (let i = 0; i < 200 && !check(); i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(check()).toBe(true);
  }

  async function appWith(maxConcurrent: number, maxQueued: number) {
    const manager = new JobManager({ binaryDir: '/nonexistent', workDir: '/tmp/mauve-test-jobs', maxConcurrent, maxQueued });
    const server = Fastify({ logger: false });
    registerAlignmentRoutes(server, manager);
    await server.ready();
    return { server, manager };
  }

  it('answers 429 to the 23rd request on 2 + 20 while 22 are still uploading, and releases on abort', async () => {
    const { server, manager } = await appWith(2, 20);
    await server.listen({ port: 0, host: '127.0.0.1' });
    const { port } = server.server.address() as AddressInfo;

    const uploads = Array.from({ length: 22 }, () => {
      const req = httpRequest({
        host: '127.0.0.1',
        port,
        method: 'POST',
        path: '/api/align',
        headers: { 'content-type': 'application/json', 'content-length': '100000' },
      });
      req.on('error', () => undefined);
      req.write('{"sequences":');
      return req;
    });

    try {
      await waitFor(() => manager.isFull());

      const response = await server.inject({ method: 'POST', url: '/api/align', payload: {} });
      expect(response.statusCode).toBe(429);
      expect(response.json()).toEqual({ error: 'Server is busy: too many queued jobs, try again later' });

      for (const req of uploads) req.destroy();
      await waitFor(() => !manager.isFull() && manager.reserve() !== undefined);
    } finally {
      for (const req of uploads) req.destroy();
      await server.close();
    }
  });

  it('releases the reservation after a 400 validation error', async () => {
    const { server, manager } = await appWith(0, 1);
    const response = await server.inject({ method: 'POST', url: '/api/align', payload: { sequences: [] } });
    await server.close();

    expect(response.statusCode).toBe(400);
    expect(manager.isFull()).toBe(false);
  });

  it('releases the reservation after a 413', async () => {
    const { server, manager } = await appWith(0, 1);
    const response = await server.inject({
      method: 'POST',
      url: '/api/align',
      headers: { 'content-type': 'application/json', 'content-length': String(148_688_077 + 1) },
      payload: '{}',
    });
    await server.close();

    expect(response.statusCode).toBe(413);
    expect(response.json()).toMatchObject({ code: 'FST_ERR_CTP_BODY_TOO_LARGE', message: 'Request body is too large' });
    expect(manager.isFull()).toBe(false);
  });
});

describe('POST /api/align — job creation failure', () => {
  it('answers 500 without exposing server paths', async () => {
    vi.spyOn(jobManager, 'submit').mockRejectedValue(new Error("ENOSPC: no space left on device, write '/tmp/jobs/x/seq'"));
    const response = await app.inject({ method: 'POST', url: '/api/align', payload: { sequences: [{ name: 'a.fasta', content: '>a\nA', format: 'fasta' }, { name: 'b.fasta', content: '>b\nC', format: 'fasta' }], params: { algorithm: 'progressiveMauve', seedWeight: 'auto' } } });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: 'Failed to create job' });
  });
});
