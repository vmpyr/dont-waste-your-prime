import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { createTestApp, cookieHeaders, setupInstance, type TestApp } from '../app.ts';

let app: Hono;
let t: TestApp;

async function fresh(): Promise<TestApp> {
  t = await createTestApp();
  app = t.app;
  return t;
}

afterEach(async () => {
  await t?.close();
});

describe('SSE stream', () => {
  it('requires a session cookie', async () => {
    await fresh();
    const res = await app.request('/api/v1/stream');
    expect(res.status).toBe(401);
  });

  it('emits an invalidate event after a bus publish', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await app.request('/api/v1/stream', { headers: cookieHeaders(s.cookie) });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/event-stream/);

    const body = res.body;
    if (!body) throw new Error('no stream body');
    const reader = body.getReader();
    const decoder = new TextDecoder();
    try {
      // publish an invalidate event for the admin user
      t.deps.bus.publish(s.adminId, {
        type: 'invalidate',
        keys: ['tasks'],
        origin: 'some-client',
      });
      const { value } = await reader.read();
      const text = decoder.decode(value);
      expect(text).toContain('event: invalidate');
      expect(text).toContain('"keys":["tasks"]');
      expect(text).toContain('"origin":"some-client"');
    } finally {
      await reader.cancel().catch(() => undefined);
    }
  });

  it('does not relay events for another user', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await app.request('/api/v1/stream', { headers: cookieHeaders(s.cookie) });
    const body = res.body;
    if (!body) throw new Error('no stream body');
    const reader = body.getReader();
    const decoder = new TextDecoder();
    try {
      // publish for a different user id
      t.deps.bus.publish('someone-else', { type: 'invalidate', keys: ['tasks'] });
      const got = await Promise.race([
        reader.read().then((r) => decoder.decode(r.value)),
        new Promise<string>((resolve) => setTimeout(() => resolve('TIMEOUT'), 100)),
      ]);
      expect(got).toBe('TIMEOUT');
    } finally {
      await reader.cancel().catch(() => undefined);
    }
  });
});