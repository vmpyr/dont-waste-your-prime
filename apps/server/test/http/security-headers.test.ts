import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { systemRepos } from '../../src/repos/index.ts';
import { createPat, createTestApp, type TestApp } from '../app.ts';

// Response header guarantees: security headers (incl. HSTS when https), a
// request id on every response (even errors), no-store on /api/v1, and JSON
// 404 (not index.html) for unknown /api/v1 paths.

let app: Hono;
let t: TestApp | null = null;

async function fresh(publicUrl = 'http://localhost:8080'): Promise<TestApp> {
  // close any previous app: double-closing a pg pool errors and leaks the schema.
  if (t) await t.close();
  const freshApp = await createTestApp({ publicUrl });
  t = freshApp;
  // Give registerAuth's boot-time setup-token provisioning a chance to finish
  // before teardown closes the DB (its promise ignores rejection).
  await new Promise((r) => setTimeout(r, 20));
  app = freshApp.app;
  return freshApp;
}

afterEach(async () => {
  await t?.close();
  t = null;
});

const CSP = 'Content-Security-Policy';

describe('security headers', () => {
  it('sends the full header set on a normal JSON response', async () => {
    await fresh();
    const res = await app.request('/api/v1/instance');
    expect(res.status).toBe(200);
    const csp = res.headers.get(CSP) ?? '';
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    expect(res.headers.get('Permissions-Policy')).toBe('camera=(), microphone=(), geolocation=()');
    expect(res.headers.get('Cross-Origin-Opener-Policy')).toBe('same-origin');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('X-Request-Id')).toBeTruthy();
    // API data must never be cached.
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('applies headers + request id to error responses too', async () => {
    await fresh();
    const res = await app.request('/api/v1/auth/me'); // unauthenticated → 401
    expect(res.status).toBe(401);
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    expect(res.headers.get(CSP)).toContain("object-src 'none'");
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Request-Id')).toBeTruthy();
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('unauthenticated');
  });

  it('sends HSTS only when the public URL is https', async () => {
    await fresh('http://localhost:8080');
    const http = await app.request('/api/v1/auth/me');
    expect(http.headers.get('Strict-Transport-Security')).toBeNull();

    await fresh('https://prime.example.com');
    const https = await app.request('/api/v1/auth/me');
    expect(https.headers.get('Strict-Transport-Security')).toBe('max-age=31536000');
  });

  it('returns a JSON 404 (not the SPA) for unknown /api/v1 paths', async () => {
    await fresh();
    const res = await app.request('/api/v1/doesnotexist');
    expect(res.status).toBe(404);
    expect(res.headers.get('Content-Type')).toContain('application/json');
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('not_found');
    expect(res.headers.get('X-Request-Id')).toBeTruthy();
    expect(res.headers.get(CSP)).toBeTruthy();
  });

  it('sets no-store on authenticated data responses', async () => {
    const appT = await fresh();
    const u = await systemRepos(appT.deps.db).users.insert({
      email: `a-${Date.now()}@example.com`,
      name: 'A',
      passwordHash: 'x',
    });
    const token = await createPat(appT.db, u.id, 'read');
    const res = await app.request('/api/v1/spaces', { headers: { Authorization: `Bearer ${token}` } });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('sets no-store on the SSE stream response', async () => {
    const appT = await fresh();
    const u = await systemRepos(appT.deps.db).users.insert({
      email: `s-${Date.now()}@example.com`,
      name: 'S',
      passwordHash: 'x',
    });
    const sha256Hex = await import('../../src/crypto/tokens.ts').then((m) => m.sha256Hex);
    await systemRepos(appT.deps.db).sessions.insert({
      id: sha256Hex('sse-secret-token'),
      userId: u.id,
      expiresAt: Date.now() + 60_000,
      userAgent: 'test',
    });
    const res = await app.request('/api/v1/stream', {
      headers: { cookie: 'prime_session=sse-secret-token' },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/event-stream');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    await res.body?.cancel();
  });
});
