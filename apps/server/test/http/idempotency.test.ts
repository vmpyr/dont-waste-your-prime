import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { z } from 'zod';
import { defineEndpoint } from '@prime/contracts';
import { createTestApp, cookieHeaders, setupInstance, type TestApp } from '../app.ts';
import { registerEndpoint } from '../../src/http/registerEndpoint.ts';

let app: Hono;
let t: TestApp;
let executions = 0;

const echo = defineEndpoint({
  method: 'POST',
  path: '/_test/echo',
  body: z.object({ value: z.number() }),
  response: z.object({ value: z.number() }),
  scope: 'rw',
});

const conflict = defineEndpoint({
  method: 'POST',
  path: '/_test/conflict',
  body: z.object({ value: z.number() }),
  response: z.object({ value: z.number() }),
  scope: 'rw',
});

async function fresh(): Promise<TestApp> {
  t = await createTestApp();
  app = t.app;
  executions = 0;
  registerEndpoint(app, t.deps, echo, async (_ctx, _c, input) => {
    executions++;
    return { value: input.body.value };
  });
  registerEndpoint(app, t.deps, conflict, async (_ctx, _c, input) => {
    executions++;
    return { value: input.body.value, conflict: true };
  });
  return t;
}

afterEach(async () => {
  await t?.close();
});

async function authed(cookie: string, path: string, body: unknown, idemKey?: string) {
  return app.request(path, {
    method: 'POST',
    headers: {
      ...cookieHeaders(cookie),
      'Content-Type': 'application/json',
      'X-Prime-Client': 'web',
      ...(idemKey ? { 'Idempotency-Key': idemKey } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe('idempotency', () => {
  it('replays the stored response for the same key; handler runs once', async () => {
    await fresh();
    const s = await setupInstance(app);
    const key = '00000000-0000-7000-8000-000000000001';

    const first = await authed(s.cookie, '/_test/echo', { value: 5 }, key);
    expect(first.status).toBe(200);
    expect((await first.json()) as { value: number }).toEqual({ value: 5 });
    expect(executions).toBe(1);

    // different body, same key → stored response is replayed
    const second = await authed(s.cookie, '/_test/echo', { value: 999 }, key);
    expect(second.status).toBe(200);
    expect((await second.json()) as { value: number }).toEqual({ value: 5 });
    expect(executions).toBe(1);
  });

  it('concurrent duplicate idempotency.put does not throw a 500', async () => {
    await fresh();
    const s = await setupInstance(app);
    const key = '00000000-0000-7000-8000-000000000009';
    const results = await Promise.all([
      authed(s.cookie, '/_test/echo', { value: 7 }, key),
      authed(s.cookie, '/_test/echo', { value: 7 }, key),
    ]);
    for (const r of results) {
      expect(r.status).toBe(200);
      expect((await r.json()) as { value: number }).toEqual({ value: 7 });
    }
  });

  it('a new key runs the handler again', async () => {
    await fresh();
    const s = await setupInstance(app);
    await authed(s.cookie, '/_test/echo', { value: 1 }, '00000000-0000-7000-8000-000000000002');
    await authed(s.cookie, '/_test/echo', { value: 2 }, '00000000-0000-7000-8000-000000000003');
    expect(executions).toBe(2);
  });

  it('unauthenticated writes do not use idempotency', async () => {
    await fresh();
    const res = await app.request('/_test/echo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'x' },
      body: JSON.stringify({ value: 1 }),
    });
    expect(res.status).toBe(401);
  });
});

describe('LWW conflict header', () => {
  it('sets X-Prime-Conflict and strips the conflict marker from the body', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await authed(s.cookie, '/_test/conflict', { value: 42 });
    expect(res.headers.get('x-prime-conflict')).toBe('overwritten');
    const body = (await res.json()) as { value: number; conflict?: unknown };
    expect(body.value).toBe(42);
    expect('conflict' in body).toBe(false);
  });

  it('no conflict header when the handler does not flag it', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await authed(s.cookie, '/_test/echo', { value: 3 });
    expect(res.headers.get('x-prime-conflict')).toBeNull();
  });
});