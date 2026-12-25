import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.js';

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
    const csp = String(headers['content-security-policy']);
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain('connect-src \'self\' https://p3.theseed.org');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('no-referrer');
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

  it('sets them on static files and API 404s', async () => {
    const file = await app.inject({ method: 'GET', url: '/index.html' });
    expectSecurityHeaders(file.headers);
    const missing = await app.inject({ method: 'GET', url: '/api/nope' });
    expect(missing.statusCode).toBe(404);
    expectSecurityHeaders(missing.headers);
  });
});
