import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { createTestApp, setupInstance, jsonReq, cookieHeaders, type TestApp } from '../app.ts';
import { runSampleSeed } from '../../src/seed/index.ts';
import { repos, systemRepos } from '../../src/repos/index.ts';

let app: Hono;
let t: TestApp;
let mayaCookie: string;
let mayaId: string;

async function seed(): Promise<void> {
  t = await createTestApp();
  app = t.app;
  await setupInstance(app);
  await runSampleSeed(t.deps, { now: '2026-12-16T15:12:00+01:00' });
  const login = await jsonReq(app, '/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
    body: JSON.stringify({ email: 'maya@example.com', password: 'prime-sample-pass' }),
  });
  mayaCookie = (login.headers.get('set-cookie') ?? '').match(/prime_session=([^;]+)/)?.[1] ?? '';
  const maya = await systemRepos(t.deps.db).users.findByEmail('maya@example.com');
  mayaId = maya?.id ?? '';
  await repos({ db: t.db.db, userId: mayaId }).settings.update({
    ...(await repos({ db: t.db.db, userId: mayaId }).settings.get()),
    icsAllToken: 'prime-all-token-abc',
  });
}

const auth = (): Record<string, string> => ({ ...cookieHeaders(mayaCookie), 'X-Prime-Client': 'web' });

afterEach(async () => {
  await t?.close();
});

describe('PAT lifecycle', () => {
  it('creates (shown once), lists (prefix only), and revokes', async () => {
    await seed();
    const created = await jsonReq(app, '/api/v1/tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({ name: 'ci', scope: 'rw' }),
    });
    expect(created.status).toBe(200);
    const token = (created.body as { token: string }).token;
    expect(token.startsWith('prime_pat_')).toBe(true);

    // The full secret is never listed again.
    const listed = await jsonReq(app, '/api/v1/tokens', {}, auth());
    const rows = listed.body as Array<{ id: string; name: string; prefix: string; scope: string }>;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.name).toBe('ci');
    // Prefix = fixed label + first 8 chars of the random part (distinguishable).
    expect(rows[0]?.prefix).toBe(token.slice(0, 18));
    expect(JSON.stringify(listed.body).includes(token.slice(8))).toBe(false);

    const id = rows[0]?.id ?? '';
    const del = await jsonReq(app, `/api/v1/tokens/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({}),
    });
    expect(del.status).toBe(200);
    expect(await jsonReq(app, '/api/v1/tokens', {}, auth())).toMatchObject({ status: 200, body: [] });
  });

  it('a fresh PAT authenticates; a revoked one is refused', async () => {
    await seed();
    const created = await jsonReq(app, '/api/v1/tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({ name: 'api', scope: 'read' }),
    });
    const token = (created.body as { token: string }).token;

    const ok = await jsonReq(app, '/api/v1/reports', {}, { Authorization: `Bearer ${token}` });
    expect(ok.status).toBe(200);

    const rows = (await jsonReq(app, '/api/v1/tokens', {}, auth())).body as Array<{ id: string }>;
    await jsonReq(app, `/api/v1/tokens/${rows[0]?.id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({}),
    });
    const refused = await jsonReq(app, '/api/v1/reports', {}, { Authorization: `Bearer ${token}` });
    expect(refused.status).toBe(401);
  });
});

describe('DELETE /account', () => {
  it('requires the matching email, then revokes sessions + tokens and 404s the ICS feed', async () => {
    await seed();

    const wrong = await jsonReq(app, '/api/v1/account', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({ email: 'other@example.com' }),
    });
    expect(wrong.status).toBe(422);

    const del = await jsonReq(app, '/api/v1/account', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({ email: 'maya@example.com' }),
    });
    expect(del.status).toBe(200);
    expect((del.body as { ok: boolean }).ok).toBe(true);

    const user = await systemRepos(t.deps.db).users.findByEmail('maya@example.com');
    expect(user?.status).toBe('pending_deletion');

    // Session cookie is revoked.
    const me = await jsonReq(app, '/api/v1/auth/me', {}, auth());
    expect(me.status).toBe(401);

    // Login is refused for pending_deletion accounts.
    const login = await jsonReq(app, '/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ email: 'maya@example.com', password: 'prime-sample-pass' }),
    });
    expect(login.status).toBe(403);

    // ICS feed returns 404 (pending_deletion → identity rejected).
    const feed = await app.request('/ics/prime-all-token-abc.ics');
    expect(feed.status).toBe(404);
  });
});
