import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyWebSocket from '@fastify/websocket';
import { JobManager, type JobManagerConfig } from './alignment/job-manager.js';
import {
  registerAlignmentRoutes,
  registerAlignmentWebSocket,
} from './alignment/routes.js';
import { ReorderJobManager, type ReorderJobManagerConfig } from './contig-reorder/job-manager.js';
import { registerReorderRoutes } from './contig-reorder/routes.js';
import { ScoringJobManager, type ScoringJobManagerConfig } from './scoring/job-manager.js';
import { registerScoringRoutes } from './scoring/routes.js';

export interface ServerOptions {
  readonly logger: boolean;
  readonly staticRoot: string;
  readonly alignment?: JobManagerConfig;
  readonly contigReorder?: ReorderJobManagerConfig;
  readonly scoring?: ScoringJobManagerConfig;
}

// Derived from the built client: one same-origin module script, inline <style>/style= attributes,
// blob: images (SVG→PNG export), same-origin fetch + WebSocket, and PATRIC genome labels.
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob:",
  "connect-src 'self' https://p3.theseed.org",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join('; ');

const SECURITY_HEADERS = {
  'content-security-policy': CONTENT_SECURITY_POLICY,
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
} as const;

export function buildApp(options: ServerOptions): FastifyInstance {
  const app = Fastify({ logger: options.logger });

  app.addHook('onRequest', async (_request, reply) => {
    reply.headers(SECURITY_HEADERS);
  });

  app.register(fastifyStatic, {
    root: options.staticRoot,
    prefix: '/',
  });

  app.get('/api/health', async () => ({ status: 'ok' }));

  if (options.alignment) {
    app.register(fastifyWebSocket);
    const jobManager = new JobManager(options.alignment);
    registerAlignmentRoutes(app, jobManager);
    app.after(() => {
      registerAlignmentWebSocket(app, jobManager);
    });
  }

  if (options.contigReorder) {
    const reorderManager = new ReorderJobManager(options.contigReorder);
    registerReorderRoutes(app, reorderManager);
  }

  if (options.scoring) {
    const scoringManager = new ScoringJobManager(options.scoring);
    registerScoringRoutes(app, scoringManager);
  }

  app.setNotFoundHandler(async (request, reply) => {
    if (request.url.startsWith('/api/')) {
      return reply.status(404).send({ error: 'Not found' });
    }
    await reply.status(200).sendFile('index.html');
  });

  return app;
}
