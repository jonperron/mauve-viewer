import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildApp, CONTENT_SECURITY_POLICY } from './app.js';

describe('security headers', () => {
  let app: FastifyInstance;
  let staticRoot: string;

  beforeAll(async () => {
    staticRoot = mkdtempSync(join(tmpdir(), 'mauve-app-test-'));
    writeFileSync(join(staticRoot, 'index.html'), '<!DOCTYPE html><title>t</title>');
    app = buildApp({ logger: false, staticRoot });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    rmSync(staticRoot, { recursive: true, force: true });
  });

  const expectSecurityHeaders = (headers: Record<string, unknown>): void => {
    // Exact match so any widening of the policy (e.g. 'unsafe-inline' scripts) fails the test.
    expect(headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['x-frame-options']).toBe('DENY');
  };

  it('sets them on API routes', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/health' });
    expect(response.statusCode).toBe(200);
    expectSecurityHeaders(response.headers);
  });

  it('sets them on the SPA fallback', async () => {
    const response = await app.inject({ method: 'GET', url: '/some/client/route' });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('<title>t</title>');
    expectSecurityHeaders(response.headers);
  });

  it('sets them on static files', async () => {
    const file = await app.inject({ method: 'GET', url: '/index.html' });
    expect(file.statusCode).toBe(200);
    expectSecurityHeaders(file.headers);
  });

  it('sets them on API 404s', async () => {
    const missing = await app.inject({ method: 'GET', url: '/api/nope' });
    expect(missing.statusCode).toBe(404);
    expectSecurityHeaders(missing.headers);
  });

  it('sets them on error responses', async () => {
    // A POST route is needed for the body parser to run; no job is ever started.
    const withApi = buildApp({
      logger: false,
      staticRoot,
      alignment: { binaryDir: staticRoot, workDir: staticRoot, maxConcurrent: 1 },
    });
    const badJson = await withApi.inject({
      method: 'POST',
      url: '/api/align',
      headers: { 'content-type': 'application/json' },
      payload: '{not json',
    });
    await withApi.close();
    expect(badJson.statusCode).toBe(400);
    expectSecurityHeaders(badJson.headers);
  });
});
