import type { FastifyInstance } from 'fastify';
import type { JobManager } from './job-manager.js';
import type { AlignmentRequest } from './types.js';
import { QueueFullError, submitSlotHooks } from '../job-limits.js';
import { submitBodyLimit } from '../body-limit.js';

/** Maximum allowed sequence content size in bytes (50 MiB, same as scoring) */
const MAX_SEQUENCE_BYTES = 50 * 1024 * 1024;

/**
 * Maximum total content of all sequences in bytes (128 MiB). Legacy Mauve has no
 * sequence-count limit; the real constraint is memory (peak ≈ 3.5× the body while
 * parsing), so the cap is on bytes: 8 × 15 MB GenBank or 2 × 50 MB both fit.
 */
const MAX_TOTAL_BYTES = 128 * 1024 * 1024;

const BODY_LIMIT = submitBodyLimit(MAX_TOTAL_BYTES, 1);

const VALID_FORMATS = ['fasta', 'genbank', 'embl', 'raw'];
/** Seed weight bounds of the legacy AlignFrame seed length slider (3–21). */
const MIN_SEED_WEIGHT = 3;
const MAX_SEED_WEIGHT = 21;
/** Largest value the C++ aligners can parse into an int; larger values reach argv as e.g. `1e+300`. */
const MAX_INT32 = 2147483647;
const NUMERIC_PARAMS = ['minLcbWeight', 'islandSize', 'backboneSize', 'maxBackboneGap'] as const;
const BOOLEAN_PARAMS = [
  'collinear', 'fullAlignment', 'extendLcbs',
  'seedFamilies', 'iterativeRefinement', 'sumOfPairsScoring',
] as const;

function validateSequence(seq: unknown, index: number): string | null {
  if (!seq || typeof seq !== 'object') {
    return `sequences[${index}]: must be an object`;
  }
  const s = seq as Record<string, unknown>;
  if (!s['name'] || !s['content'] || !s['format']) {
    return 'Each sequence must have name, content, and format';
  }
  if (typeof s['name'] !== 'string') {
    return `sequences[${index}].name: must be a string`;
  }
  if (typeof s['content'] !== 'string') {
    return `sequences[${index}].content: must be a string`;
  }
  if (typeof s['format'] !== 'string' || !VALID_FORMATS.includes(s['format'])) {
    return `Invalid sequence format: ${String(s['format'])}`;
  }
  return null;
}

function validateParams(params: Readonly<Record<string, unknown>>): string | null {
  const seedWeight = params['seedWeight'];
  const validSeedWeight = seedWeight === 'auto' || (
    typeof seedWeight === 'number' && Number.isInteger(seedWeight) &&
    seedWeight >= MIN_SEED_WEIGHT && seedWeight <= MAX_SEED_WEIGHT
  );
  if (!validSeedWeight) {
    return `params.seedWeight: must be 'auto' or an integer between ${MIN_SEED_WEIGHT} and ${MAX_SEED_WEIGHT}`;
  }
  for (const key of NUMERIC_PARAMS) {
    const value = params[key];
    if (value !== undefined && !(typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_INT32)) {
      return `params.${key}: must be an integer between 0 and ${MAX_INT32}`;
    }
  }
  for (const key of BOOLEAN_PARAMS) {
    if (params[key] !== undefined && typeof params[key] !== 'boolean') {
      return `params.${key}: must be a boolean`;
    }
  }
  return null;
}

export function registerAlignmentRoutes(
  app: FastifyInstance,
  jobManager: JobManager,
): void {
  const slots = submitSlotHooks(jobManager);

  /** POST /api/align — Submit a new alignment job */
  app.post<{ Body: AlignmentRequest }>('/api/align', { bodyLimit: BODY_LIMIT, ...slots.hooks }, async (request, reply) => {
    const body = request.body;

    if (!body?.sequences || !Array.isArray(body.sequences) || body.sequences.length < 2) {
      return reply.status(400).send({ error: 'At least two sequences are required' });
    }

    if (!body.params?.algorithm) {
      return reply.status(400).send({ error: 'Algorithm selection is required' });
    }

    const validAlgorithms = ['mauveAligner', 'progressiveMauve'];
    if (!validAlgorithms.includes(body.params.algorithm)) {
      return reply.status(400).send({ error: 'Invalid algorithm' });
    }

    for (const [index, seq] of body.sequences.entries()) {
      const seqError = validateSequence(seq, index);
      if (seqError) {
        return reply.status(400).send({ error: seqError });
      }
    }

    const paramsError = validateParams({ ...body.params });
    if (paramsError) {
      return reply.status(400).send({ error: paramsError });
    }

    const sizes = body.sequences.map((seq) =>
      typeof seq.content === 'string' ? Buffer.byteLength(seq.content, 'utf-8') : 0,
    );
    const oversized = sizes.findIndex((size) => size > MAX_SEQUENCE_BYTES);
    if (oversized !== -1) {
      return reply.status(400).send({ error: `sequences[${oversized}]: content exceeds maximum allowed size` });
    }
    if (sizes.reduce((a, b) => a + b, 0) > MAX_TOTAL_BYTES) {
      return reply.status(400).send({ error: 'sequences: total content exceeds maximum allowed size' });
    }

    let jobId: string;
    try {
      jobId = await jobManager.submit(body, slots.reservationFor(request));
    } catch (err) {
      if (err instanceof QueueFullError) {
        return reply.status(429).send({ error: err.message });
      }
      // Write errors carry server paths; log them, answer generically
      request.log.error(err);
      return reply.status(500).send({ error: 'Failed to create job' });
    }
    return reply.status(201).send({ jobId, status: 'queued' });
  });

  /** GET /api/align/:jobId/status — Get job status */
  app.get<{ Params: { jobId: string } }>(
    '/api/align/:jobId/status',
    async (request, reply) => {
      const status = jobManager.getStatus(request.params.jobId);
      if (!status) {
        return reply.status(404).send({ error: 'Job not found' });
      }
      return status;
    },
  );

  /** DELETE /api/align/:jobId — Cancel a running job */
  app.delete<{ Params: { jobId: string } }>(
    '/api/align/:jobId',
    async (request, reply) => {
      const cancelled = jobManager.cancel(request.params.jobId);
      if (!cancelled) {
        return reply.status(409).send({ error: 'Job cannot be cancelled' });
      }
      return reply.status(204).send();
    },
  );

  /** GET /api/align/:jobId/result — Download alignment result */
  app.get<{ Params: { jobId: string } }>(
    '/api/align/:jobId/result',
    async (request, reply) => {
      const result = await jobManager.getResult(request.params.jobId);
      if (result === undefined) {
        return reply.status(404).send({ error: 'Result not available' });
      }
      return reply
        .header('Content-Type', 'text/plain; charset=utf-8')
        .send(result);
    },
  );
}

/**
 * Registers the WebSocket progress endpoint.
 * Requires @fastify/websocket to be registered on the app.
 *
 * GET /api/align/:jobId/progress (WebSocket upgrade)
 */
export function registerAlignmentWebSocket(
  app: FastifyInstance,
  jobManager: JobManager,
): void {
  app.get<{ Params: { jobId: string } }>(
    '/api/align/:jobId/progress',
    { websocket: true },
    (socket, request) => {
      const { jobId } = request.params;
      const status = jobManager.getStatus(jobId);

      if (!status) {
        socket.close(4004, 'Job not found');
        return;
      }

      const listener = (event: { readonly jobId: string; readonly type: string; readonly message?: string }) => {
        try {
          socket.send(JSON.stringify(event));
        } catch {
          // Connection may have closed
        }

        if (event.type === 'completed' || event.type === 'failed' || event.type === 'cancelled') {
          socket.close(1000, event.type);
        }
      };

      jobManager.addProgressListener(jobId, listener);

      socket.on('close', () => {
        jobManager.removeProgressListener(jobId, listener);
      });
    },
  );
}
