import type { FastifyInstance } from 'fastify';
import type { ScoringJobManager } from './job-manager.js';
import type { ScoringRequest } from './types.js';
import { QueueFullError, submitSlotHooks } from '../job-limits.js';
import { submitBodyLimit } from '../body-limit.js';

const VALID_FORMATS = new Set(['fasta', 'genbank']);

/** Maximum allowed sequence content size in bytes (50 MB) */
const MAX_SEQUENCE_BYTES = 50 * 1024 * 1024;

/** Reference + assembly */
const BODY_LIMIT = submitBodyLimit(MAX_SEQUENCE_BYTES, 2);

function validateSequenceInput(
  seq: unknown,
  label: string,
): string | null {
  if (!seq || typeof seq !== 'object') {
    return `${label}: must be an object`;
  }
  const s = seq as Record<string, unknown>;
  if (typeof s['name'] !== 'string' || !s['name']) {
    return `${label}: name is required`;
  }
  if (typeof s['content'] !== 'string' || !s['content']) {
    return `${label}: content is required`;
  }
  if (Buffer.byteLength(s['content'] as string, 'utf-8') > MAX_SEQUENCE_BYTES) {
    return `${label}: content exceeds maximum allowed size`;
  }
  if (typeof s['format'] !== 'string' || !VALID_FORMATS.has(s['format'])) {
    return `${label}: format must be fasta or genbank`;
  }
  return null;
}

function validateOptions(options: unknown): string | null {
  if (options === undefined || options === null) return null;
  if (typeof options !== 'object') return 'options: must be an object';
  const o = options as Record<string, unknown>;
  if (o['weight'] !== undefined) {
    if (typeof o['weight'] !== 'number' || !Number.isFinite(o['weight']) || o['weight'] <= 0) {
      return 'options.weight: must be a positive number';
    }
  }
  return null;
}

export function registerScoringRoutes(
  app: FastifyInstance,
  jobManager: ScoringJobManager,
): void {
  const slots = submitSlotHooks(jobManager);

  /** POST /api/score — Submit a new assembly scoring job */
  app.post<{ Body: ScoringRequest }>('/api/score', { bodyLimit: BODY_LIMIT, ...slots.hooks }, async (request, reply) => {
    const body = request.body;

    if (!body || typeof body !== 'object') {
      return reply.status(400).send({ error: 'Request body is required' });
    }

    const refError = validateSequenceInput(body.reference, 'reference');
    if (refError) {
      return reply.status(400).send({ error: refError });
    }

    const asmError = validateSequenceInput(body.assembly, 'assembly');
    if (asmError) {
      return reply.status(400).send({ error: asmError });
    }

    const optionsError = validateOptions(body.options);
    if (optionsError) {
      return reply.status(400).send({ error: optionsError });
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

  /** GET /api/score/:jobId/status — Get job status */
  app.get<{ Params: { jobId: string } }>(
    '/api/score/:jobId/status',
    async (request, reply) => {
      const status = jobManager.getStatus(request.params.jobId);
      if (!status) {
        return reply.status(404).send({ error: 'Job not found' });
      }
      return status;
    },
  );

  /** DELETE /api/score/:jobId — Cancel a running or queued job */
  app.delete<{ Params: { jobId: string } }>(
    '/api/score/:jobId',
    async (request, reply) => {
      const cancelled = jobManager.cancel(request.params.jobId);
      if (!cancelled) {
        return reply.status(409).send({ error: 'Job cannot be cancelled' });
      }
      return reply.status(204).send();
    },
  );

  /** GET /api/score/:jobId/result — Download scoring result (XMFA alignment) */
  app.get<{ Params: { jobId: string } }>(
    '/api/score/:jobId/result',
    async (request, reply) => {
      const result = await jobManager.getResult(request.params.jobId);
      if (result === undefined) {
        return reply.status(404).send({ error: 'Result not available' });
      }
      return reply
        .header('Content-Type', 'application/json; charset=utf-8')
        .send(result);
    },
  );
}
