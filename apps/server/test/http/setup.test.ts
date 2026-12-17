import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { createTestApp, setupInstance, type TestApp } from '../app.ts';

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

describe('GET /instance', () => {
  it('reports not-set-up state with no vapid key', async () => {
    await fresh();
    const res = await app.request('/api/v1/instance');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      setupDone: boolean;
      name: string;
      registrationMode: string;
      vapidPublicKey: unknown;
      version: string;
      sourceUrl: string;
    };
    expect(body.setupDone).toBe(false);
    expect(body.registrationMode).toBe('invite');
    expect(body.vapidPublicKey).toBeNull();
    expect(typeof body.version).toBe('string');
    expect(body.sourceUrl.length).toBeGreaterThan(0);
  });
});

describe('setup flow', () => {
  it('creates an admin, session, and instance settings; returns me', async () => {
    await fresh();
    const res = await app.request('/api/v1/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({
        setupToken: 'prime-test-setup',
        instanceName: 'My Instance',
        registrationMode: 'open',
        admin: { name: 'Admin', email: 'admin@example.com', password: 'password12345' },
      }),
    });
    expect(res.status).toBe(200);
    const setCookie = res.headers.get('set-cookie');
    expect(setCookie).toMatch(/prime_session=/);
    const body = (await res.json()) as {
      user: { role: string; id: string; name: string };
      settings: { timezone: string };
    };
    expect(body.user.role).toBe('admin');
    expect(body.user.name).toBe('Admin');
    expect(typeof body.settings).toBe('object');

    // instance now reports set-up-done
    const inst = (await (await app.request('/api/v1/instance')).json()) as { setupDone: boolean; name: string };
    expect(inst.setupDone).toBe(true);
    expect(inst.name).toBe('My Instance');
  });

  it('409s when already set up', async () => {
    await fresh();
    await setupInstance(app);
    const res = await app.request('/api/v1/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({
        setupToken: 'prime-test-setup',
        instanceName: 'Second',
        registrationMode: 'invite',
        admin: { name: 'A', email: 'a@example.com', password: 'password12345' },
      }),
    });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('conflict');
  });

  it('422 on invalid body (short password)', async () => {
    await fresh();
    const res = await app.request('/api/v1/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({
        instanceName: 'X',
        registrationMode: 'invite',
        admin: { name: 'A', email: 'a@example.com', password: 'short' },
      }),
    });
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: { code: string; details: unknown } };
    expect(body.error.code).toBe('validation');
    expect(body.error.details).toBeTruthy();
  });
});

describe('system endpoints', () => {
  it('GET /healthz reports ok + version + db backend', async () => {
    await fresh();
    const res = await app.request('/healthz');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; version: string; db: string };
    expect(body.ok).toBe(true);
    expect(typeof body.version).toBe('string');
    expect(['sqlite', 'postgres']).toContain(body.db);
  });

  it('GET /api/v1/openapi.json returns a 3.1 document', async () => {
    await fresh();
    const res = await app.request('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const doc = (await res.json()) as { openapi: string; paths: Record<string, unknown> };
    expect(doc.openapi).toBe('3.1.0');
    expect(doc.paths['/setup']).toBeTruthy();
    expect(doc.paths['/auth/login']).toBeTruthy();
  });

  it('unknown /api path returns JSON 404', async () => {
    await fresh();
    const res = await app.request('/api/v1/nope');
    expect(res.status).toBe(404);
  });
});