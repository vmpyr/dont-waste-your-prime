import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { z } from 'zod';
import { defineEndpoint } from '@prime/contracts';
import { createTestApp, setupInstance, createPat, type TestApp } from '../app.ts';
import { registerEndpoint } from '../../src/http/registerEndpoint.ts';

let app: Hono;
let t: TestApp;

/** Test-only rw endpoint so PAT scope mechanics can be exercised. */
const echo = defineEndpoint({
  method: 'POST',
  path: '/_test/echo',
  body: z.object({ value: z.number() }),
  response: z.object({ value: z.number() }),
  scope: 'rw',
});

async function fresh(): Promise<TestApp> {
  t = await createTestApp();
  app = t.app;
  registerEndpoint(app, t.deps, echo, async (_ctx, _c, input) => ({ value: input.body.value }));
  return t;
}

afterEach(async () => {
  await t?.close();
});

describe('PAT scope enforcement', () => {
  it('a read PAT is blocked from a write endpoint', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'read');
    const res = await app.request('/_test/echo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ value: 7 }),
    });
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('forbidden');
  });

  it('a read PAT is allowed on a GET endpoint', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'read');
    const res = await app.request('/api/v1/instance', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
  });
});

describe('PAT path restrictions', () => {
  it('PATs are blocked from /admin', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const res = await app.request('/api/v1/admin/users', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(403);
  });

  it('PATs are blocked from /auth', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const res = await app.request('/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(403);
  });

  it('an invalid PAT is ignored on public endpoints', async () => {
    await fresh();
    const res = await app.request('/api/v1/instance', {
      headers: { Authorization: 'Bearer prime_pat_doesnotexist' },
    });
    // Public scope: unknown credentials are treated as absent, not errors.
    expect(res.status).toBe(200);
  });
});