// Security regression tests: status enforcement, atomic single-use
// flows, setup takeover, CSRF/415, throttling, PAT revocation, invites,
// idempotency, last-admin, and input validation. Runs on SQLite and Postgres.
import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { z } from 'zod';
import { defineEndpoint } from '@prime/contracts';
import { systemRepos } from '../../src/repos/index.ts';
import { hashPassword } from '../../src/services/auth/authService.ts';
import {
  createTestApp,
  cookieHeaders,
  createPat,
  sessionCookie,
  setupInstance,
  type TestApp,
} from '../app.ts';

let app: Hono;
let t: TestApp;

async function fresh(): Promise<TestApp> {
  t = await createTestApp();
  app = t.app;
  return t;
}

async function freshTrustProxy(): Promise<TestApp> {
  t = await createTestApp({ trustProxy: true });
  app = t.app;
  return t;
}

afterEach(async () => {
  await t?.close();
});

function tokenFromUrl(url: string): string {
  const m = url.match(/\/(?:invite|reset)\/([^/]+)$/);
  const token = m?.[1];
  if (!token) throw new Error(`no token in url: ${url}`);
  return token;
}

async function createUser(email: string, role: 'admin' | 'user' = 'user'): Promise<{ id: string; email: string }> {
  const sys = systemRepos(t.db.db);
  const user = await sys.users.insert({
    email,
    name: email,
    passwordHash: await hashPassword('password12345'),
    role,
  });
  return { id: user.id, email: user.email };
}

async function loginAndGetCookie(email: string): Promise<string> {
  const res = await app.request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
    body: JSON.stringify({ email, password: 'password12345' }),
  });
  expect(res.status).toBe(200);
  const cookie = sessionCookie(res);
  if (!cookie) throw new Error('no session cookie');
  return cookie;
}

const json = (cookie: string, body: unknown, headers: Record<string, string> = {}) => ({
  method: 'POST' as const,
  headers: { ...cookieHeaders(cookie), 'Content-Type': 'application/json', 'X-Prime-Client': 'web', ...headers },
  body: JSON.stringify(body),
});

describe('account status enforcement', () => {
  it('a disabled user loses access via cookie and PAT; a disabled admin cannot act', async () => {
    await fresh();
    const s = await setupInstance(app);
    const sys = systemRepos(t.db.db);
    const junior = await createUser('junior@example.com');

    // Give junior a session and a PAT, then disable them.
    const juniorCookie = await loginAndGetCookie(junior.email);
    const pat = await createPat(t.db, junior.id, 'rw');
    const me = await app.request('/api/v1/auth/me', { headers: cookieHeaders(juniorCookie) });
    expect(me.status).toBe(200);

    const patch = await app.request(`/api/v1/admin/users/${junior.id}`, {
      method: 'PATCH',
      headers: { ...cookieHeaders(s.cookie), 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ status: 'disabled' }),
    });
    expect(patch.status).toBe(200);

    // The revoked session and PAT are now dead (cookie deleted + status check).
    const meAfter = await app.request('/api/v1/auth/me', { headers: cookieHeaders(juniorCookie) });
    expect(meAfter.status).toBe(401);
    const tasks = await app.request('/api/v1/tasks?view=unscheduled', {
      headers: { Authorization: `Bearer ${pat}` },
    });
    expect(tasks.status).toBe(401);

    // Disabling an admin kills their admin powers immediately.
    const admin2 = await createUser('admin2@example.com', 'admin');
    const admin2Pat = await createPat(t.db, admin2.id, 'rw');
    await app.request(`/api/v1/admin/users/${admin2.id}`, {
      method: 'PATCH',
      headers: { ...cookieHeaders(s.cookie), 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ role: 'admin', status: 'disabled' }),
    });
    const adminReqByPat = await app.request('/api/v1/admin/users', {
      headers: { Authorization: `Bearer ${admin2Pat}` },
    });
    expect(adminReqByPat.status).toBe(401);
    void sys;
  });

  it('pending-deletion status also blocks cookie + PAT access', async () => {
    await fresh();
    const s = await setupInstance(app);
    const sys = systemRepos(t.db.db);
    const leaver = await createUser('leaver@example.com');
    const cookie = await loginAndGetCookie(leaver.email);
    const pat = await createPat(t.db, leaver.id, 'read');

    await app.request(`/api/v1/admin/users/${leaver.id}`, {
      method: 'PATCH',
      headers: { ...cookieHeaders(s.cookie), 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ status: 'pending_deletion' }),
    });

    const user = await sys.users.findById(leaver.id);
    expect(user?.status).toBe('pending_deletion');
    expect(user?.deletionRequestedAt).not.toBeNull();

    const meAfter = await app.request('/api/v1/auth/me', { headers: cookieHeaders(cookie) });
    expect(meAfter.status).toBe(401);
    const stream = await app.request('/api/v1/stream', { headers: cookieHeaders(cookie) });
    expect(stream.status).toBe(401);
    const viaPat = await app.request('/api/v1/spaces', {
      headers: { Authorization: `Bearer ${pat}` },
    });
    expect(viaPat.status).toBe(401);
  });
});

describe('atomic single-use flows', () => {
  it('parallel invite accepts create exactly one account', async () => {
    await fresh();
    const s = await setupInstance(app);
    const created = await app.request('/api/v1/admin/invites', {
      method: 'POST',
      headers: { ...cookieHeaders(s.cookie), 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ expiresIn: '7d' }),
    });
    const url = ((await created.json()) as { url: string }).url;
    const token = tokenFromUrl(url);
    const email = (i: number): string => `race-${i}@example.com`;

    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        app.request(`/api/v1/auth/invite/${token}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
          body: JSON.stringify({ name: `Race ${i}`, email: email(i), password: 'password12345' }),
        }),
      ),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((st) => st === 200)).toHaveLength(1);
    expect(statuses.filter((st) => st === 410)).toHaveLength(4);
    const users = await systemRepos(t.db.db).users.list();
    // setup admin + exactly one invite user
    expect(users.map((u) => u.email).filter((e) => e.startsWith('race-'))).toHaveLength(1);
  });

  it('parallel password resets use the link exactly once', async () => {
    await fresh();
    const s = await setupInstance(app);
    const victim = await createUser('victim@example.com');
    const link = await app.request(`/api/v1/admin/users/${victim.id}/reset-link`, {
      method: 'POST',
      headers: { ...cookieHeaders(s.cookie), 'X-Prime-Client': 'web' },
    });
    const url = ((await link.json()) as { url: string }).url;
    const token = tokenFromUrl(url);

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        app.request(`/api/v1/auth/reset/${token}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
          body: JSON.stringify({ password: 'new-password-42' }),
        }),
      ),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((st) => st === 200)).toHaveLength(1);
    expect(statuses.filter((st) => st === 410)).toHaveLength(4);
  });

  it('parallel setups create exactly one admin', async () => {
    await fresh();
    const body = (i: number) => ({
      setupToken: 'prime-test-setup',
      instanceName: 'Race',
      registrationMode: 'invite' as const,
      admin: { name: 'Admin', email: `admin${i}@example.com`, password: 'password12345' },
    });
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        app.request('/api/v1/setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
          body: JSON.stringify(body(i)),
        }),
      ),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((st) => st === 200)).toHaveLength(1);
    expect(statuses.filter((st) => st === 409)).toHaveLength(4);
    const admins = (await systemRepos(t.db.db).users.list()).filter((u) => u.role === 'admin');
    expect(admins).toHaveLength(1);
  });
});

describe('setup takeover protection', () => {
  it('403 without / with a wrong setup code', async () => {
    await fresh();
    const base = {
      instanceName: 'X',
      registrationMode: 'invite' as const,
      admin: { name: 'A', email: 'a@example.com', password: 'password12345' },
    };
    const noToken = await app.request('/api/v1/setup', json('', { ...base }));
    expect(noToken.status).toBe(422);
    const wrong = await app.request(
      '/api/v1/setup',
      json('', { ...base, setupToken: 'wrong-code' }),
    );
    expect(wrong.status).toBe(403);
    const ok = await app.request(
      '/api/v1/setup',
      json('', { ...base, setupToken: 'prime-test-setup' }),
    );
    expect(ok.status).toBe(200);
  });
});

describe('CSRF + content types', () => {
  it('text/plain login is rejected with 415 (form attack)', async () => {
    await fresh();
    await setupInstance(app);
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ email: 'admin@example.com', password: 'password12345' }),
    });
    expect(res.status).toBe(415);
  });

  it('json login without the client header is allowed (preflight-safe)', async () => {
    await fresh();
    await setupInstance(app);
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@example.com', password: 'password12345' }),
    });
    expect(res.status).toBe(200);
  });

  it('public logout without header or json content type is 403', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await app.request('/api/v1/auth/logout', {
      method: 'POST',
      headers: cookieHeaders(s.cookie),
    });
    expect(res.status).toBe(403);
    // with the header it works
    const ok = await app.request('/api/v1/auth/logout', {
      method: 'POST',
      headers: { ...cookieHeaders(s.cookie), 'X-Prime-Client': 'web' },
    });
    expect(ok.status).toBe(200);
  });

  it('/notify/action is exempt from the CSRF header rule', async () => {
    await fresh();
    const res = await app.request('/api/v1/notify/action?t=garbage', { method: 'POST' });
    // Reaches the handler (invalid token, not a CSRF 403).
    expect(res.status).not.toBe(403);
    expect(((await res.json()) as { error?: { code?: string } }).error?.code).not.toBe('forbidden');
  });

  it('setup requires the json content type', async () => {
    await fresh();
    const res = await app.request('/api/v1/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'instanceName=x',
    });
    expect(res.status).toBe(415);
  });
});

describe('throttling', () => {
  it('parallel wrong-password logins cannot exceed the budget', async () => {
    await fresh();
    await setupInstance(app);
    const attempts = Array.from({ length: 25 }, () =>
      app.request('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
        body: JSON.stringify({ email: 'ghost@example.com', password: 'wrong' }),
      }),
    );
    const results = await Promise.all(attempts);
    const statuses = results.map((r) => r.status);
    // Only the first 6 reserved slots are evaluated; the rest get 429.
    expect(statuses.filter((st) => st === 401)).toHaveLength(6);
    expect(statuses.filter((st) => st === 429)).toHaveLength(19);
    expect(results.some((r) => r.headers.get('retry-after'))).toBe(true);
  });

  it('parallel registrations in open mode are capped per IP', async () => {
    await fresh();
    await setupInstance(app);
    await systemRepos(t.db.db).instanceKv.set('registration_mode', 'open');
    const attempts = Array.from({ length: 25 }, (_, i) =>
      app.request('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
        body: JSON.stringify({ name: `R${i}`, email: `reg-${i}@example.com`, password: 'password12345' }),
      }),
    );
    const results = await Promise.all(attempts);
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((st) => st === 200)).toHaveLength(20);
    expect(statuses.filter((st) => st === 429)).toHaveLength(5);
  });

  it('with PRIME_TRUST_PROXY the rightmost X-Forwarded-For entry is used', async () => {
    await freshTrustProxy();
    await setupInstance(app);
    // Each request spoofs a different first entry but shares the same real IP
    // appended by the (trusted) proxy on the right; distinct emails so only the
    // per-IP bucket accumulates.
    for (let i = 0; i < 21; i++) {
      const res = await app.request('/api/v1/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Prime-Client': 'web',
          'X-Forwarded-For': `${10 + i}.0.0.1, 203.0.113.7`,
        },
        body: JSON.stringify({ email: `ghost-${i}@example.com`, password: 'wrong' }),
      });
      if (i < 20) expect(res.status).toBe(401);
      else expect(res.status).toBe(429);
    }
  });
});

describe('reset/change revoke PATs and links', () => {
  it('password reset revokes sessions, PATs and outstanding reset links', async () => {
    await fresh();
    const s = await setupInstance(app);
    const victim = await createUser('victim@example.com');
    const cookie = await loginAndGetCookie(victim.email);
    const pat = await createPat(t.db, victim.id, 'rw');

    // Two reset links: the second invalidates the first.
    const link1 = await app.request(`/api/v1/admin/users/${victim.id}/reset-link`, {
      method: 'POST',
      headers: { ...cookieHeaders(s.cookie), 'X-Prime-Client': 'web' },
    });
    const token1 = tokenFromUrl(((await link1.json()) as { url: string }).url);
    const link2 = await app.request(`/api/v1/admin/users/${victim.id}/reset-link`, {
      method: 'POST',
      headers: { ...cookieHeaders(s.cookie), 'X-Prime-Client': 'web' },
    });
    const token2 = tokenFromUrl(((await link2.json()) as { url: string }).url);

    const stale = await app.request(`/api/v1/auth/reset/${token1}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ password: 'new-password-42' }),
    });
    expect(stale.status).toBe(410);

    const reset = await app.request(`/api/v1/auth/reset/${token2}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ password: 'new-password-42' }),
    });
    expect(reset.status).toBe(200);

    // Session and PAT both revoked.
    const me = await app.request('/api/v1/auth/me', { headers: cookieHeaders(cookie) });
    expect(me.status).toBe(401);
    const viaPat = await app.request('/api/v1/tasks?view=unscheduled', {
      headers: { Authorization: `Bearer ${pat}` },
    });
    expect(viaPat.status).toBe(401);
  });

  it('password change revokes PATs, sessions and outstanding reset links', async () => {
    await fresh();
    const s = await setupInstance(app);
    const user = await createUser('changer@example.com');
    const cookie = await loginAndGetCookie(user.email);
    const pat = await createPat(t.db, user.id, 'rw');

    const link = await app.request(`/api/v1/admin/users/${user.id}/reset-link`, {
      method: 'POST',
      headers: { ...cookieHeaders(s.cookie), 'X-Prime-Client': 'web' },
    });
    const token = tokenFromUrl(((await link.json()) as { url: string }).url);

    const change = await app.request('/api/v1/auth/password', {
      method: 'POST',
      headers: { ...cookieHeaders(cookie), 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ current: 'password12345', next: 'new-password-42' }),
    });
    expect(change.status).toBe(200);

    const viaPat = await app.request('/api/v1/tasks?view=unscheduled', {
      headers: { Authorization: `Bearer ${pat}` },
    });
    expect(viaPat.status).toBe(401);
    // the outstanding reset link is dead
    const reset = await app.request(`/api/v1/auth/reset/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ password: 'hijacked-password' }),
    });
    expect(reset.status).toBe(410);
  });
});

describe('invite tokens are not persisted', () => {
  it('create returns the URL once; the list and instance_kv never hold it', async () => {
    await fresh();
    const s = await setupInstance(app);
    const created = await app.request('/api/v1/admin/invites', {
      method: 'POST',
      headers: { ...cookieHeaders(s.cookie), 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ expiresIn: '7d' }),
    });
    const url = ((await created.json()) as { url: string }).url;
    const token = tokenFromUrl(url);

    const list = (await (
      await app.request('/api/v1/admin/invites', { headers: cookieHeaders(s.cookie) })
    ).json()) as Array<{ url: string | null; id: string }>;
    expect(list[0]?.url).toBeNull();

    const kv = systemRepos(t.db.db).instanceKv;
    expect(await kv.get(`invite_token:${list[0]?.id}`)).toBeNull();

    // the once-returned URL still works
    const info = await app.request(`/api/v1/auth/invite/${token}`);
    expect(((await info.json()) as { valid: boolean }).valid).toBe(true);
  });

  it('accepting an invite does not write any invite_token kv row', async () => {
    await fresh();
    const s = await setupInstance(app);
    const created = await app.request('/api/v1/admin/invites', {
      method: 'POST',
      headers: { ...cookieHeaders(s.cookie), 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ expiresIn: '24h' }),
    });
    const token = tokenFromUrl(((await created.json()) as { url: string }).url);
    await app.request(`/api/v1/auth/invite/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ name: 'Ivy', email: 'ivy@example.com', password: 'password12345' }),
    });
    const rows = await t.db.db.selectFrom('instance_kv').select('key').execute();
    expect(rows.some((r) => r.key.startsWith('invite_token:'))).toBe(false);
  });
});

describe('idempotency for sensitive endpoints', () => {
  it('secret-returning endpoints skip idempotency storage and replay', async () => {
    await fresh();
    const s = await setupInstance(app);
    const key = '00000000-0000-7000-8000-0000000000aa';
    const mk = () =>
      app.request('/api/v1/tokens', {
        method: 'POST',
        headers: {
          ...cookieHeaders(s.cookie),
          'Content-Type': 'application/json',
          'X-Prime-Client': 'web',
          'Idempotency-Key': key,
        },
        body: JSON.stringify({ name: 'ci', scope: 'rw' }),
      });
    const first = await mk();
    const second = await mk();
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    // Two distinct tokens → the handler ran twice, nothing was replayed.
    const t1 = ((await first.json()) as { token: string }).token;
    const t2 = ((await second.json()) as { token: string }).token;
    expect(t1).not.toBe(t2);
    const stored = await t.db.db
      .selectFrom('applied_mutations')
      .select('response')
      .where('user_id', '=', s.adminId)
      .execute();
    expect(stored.length).toBe(0);
  });

  it('an idempotency key cannot be replayed across endpoints', async () => {
    // Fresh app with two echo endpoints registered before the first request
    // (Hono freezes the router on first dispatch).
    t = await createTestApp();
    app = t.app;
    const { registerEndpoint } = await import('../../src/http/registerEndpoint.ts');
    const echo = defineEndpoint({
      method: 'POST',
      path: '/_test/echo-a',
      body: z.object({ value: z.number() }),
      response: z.object({ value: z.number() }),
      scope: 'rw',
    });
    const echo2 = defineEndpoint({
      method: 'POST',
      path: '/_test/echo-b',
      body: z.object({ value: z.number() }),
      response: z.object({ value: z.number() }),
      scope: 'rw',
    });
    registerEndpoint(app, t.deps, echo, async (_ctx, _c, input) => ({ value: input.body.value }));
    registerEndpoint(app, t.deps, echo2, async (_ctx, _c, input) => ({ value: input.body.value + 1 }));
    const s = await setupInstance(app);
    const key = '00000000-0000-7000-8000-0000000000bb';
    const call = (path: string, value: number) =>
      app.request(path, {
        method: 'POST',
        headers: {
          ...cookieHeaders(s.cookie),
          'Content-Type': 'application/json',
          'X-Prime-Client': 'web',
          'Idempotency-Key': key,
        },
        body: JSON.stringify({ value }),
      });
    const a = await call('/_test/echo-a', 5);
    const b = await call('/_test/echo-b', 5);
    // Different endpoint → different stored key → the handler actually ran.
    expect(((await a.json()) as { value: number }).value).toBe(5);
    expect(((await b.json()) as { value: number }).value).toBe(6);
  });
});

describe('last-admin protection', () => {
  it('the last active admin cannot DELETE /account', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await app.request('/api/v1/account', {
      method: 'DELETE',
      headers: { ...cookieHeaders(s.cookie), 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ email: s.email }),
    });
    expect(res.status).toBe(409);
    const user = await systemRepos(t.db.db).users.findById(s.adminId);
    expect(user?.status).toBe('active');
  });

  it('parallel demotions of two admins leave at least one active admin', async () => {
    await fresh();
    const s = await setupInstance(app);
    const a2 = await createUser('admin2@example.com', 'admin');
    const cookie2 = await loginAndGetCookie(a2.email);

    const demoteB = app.request(`/api/v1/admin/users/${a2.id}`, {
      method: 'PATCH',
      headers: { ...cookieHeaders(s.cookie), 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ role: 'user' }),
    });
    const demoteA = app.request(`/api/v1/admin/users/${s.adminId}`, {
      method: 'PATCH',
      headers: { ...cookieHeaders(cookie2), 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ role: 'user' }),
    });
    const [rb, ra] = await Promise.all([demoteB, demoteA]);
    const statuses = [rb.status, ra.status].sort();
    expect(statuses).toEqual([200, 409]);
    const activeAdmins = (await systemRepos(t.db.db).users.list()).filter(
      (u) => u.role === 'admin' && u.status === 'active',
    );
    expect(activeAdmins.length).toBe(1);
  });
});

describe('input validation + PAT blocklist', () => {
  it('emails are trimmed, lowercased and length-checked; names/passwords bounded', async () => {
    await fresh();
    await setupInstance(app);
    await systemRepos(t.db.db).instanceKv.set('registration_mode', 'open');
    const longEmail = `${'a'.repeat(250)}@example.com`;
    const cases: Array<[Record<string, unknown>, number]> = [
      [{ name: 'R', email: '   REX@EXAMPLE.COM  ', password: 'password12345' }, 200],
      [{ name: 'R', email: 'not-an-email', password: 'password12345' }, 422],
      [{ name: 'R', email: '', password: 'password12345' }, 422],
      [{ name: 'R', email: longEmail, password: 'password12345' }, 422],
      [{ name: 'n'.repeat(101), email: 'n2@example.com', password: 'password12345' }, 422],
      [{ name: 'R', email: 'p@example.com', password: 'p'.repeat(1025) }, 422],
    ];
    for (const [body, expected] of cases) {
      const res = await app.request('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
        body: JSON.stringify(body),
      });
      expect(res.status).toBe(expected);
    }
    // whitespace/uppercase email normalized on insert → login finds it
    const login = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ email: 'rex@example.com', password: 'password12345' }),
    });
    expect(login.status).toBe(200);
  });

  it('PATs cannot call DELETE /account', async () => {
    await fresh();
    const s = await setupInstance(app);
    const pat = await createPat(t.db, s.adminId, 'rw');
    const res = await app.request('/api/v1/account', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pat}` },
      body: JSON.stringify({ email: s.email }),
    });
    expect(res.status).toBe(403);
  });

  it('the PAT display prefix includes random material', async () => {
    await fresh();
    const s = await setupInstance(app);
    const created = await app.request('/api/v1/tokens', {
      method: 'POST',
      headers: { ...cookieHeaders(s.cookie), 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ name: 'ci', scope: 'rw' }),
    });
    const token = ((await created.json()) as { token: string }).token;
    const listed = (await (
      await app.request('/api/v1/tokens', { headers: cookieHeaders(s.cookie) })
    ).json()) as Array<{ prefix: string }>;
    expect(listed[0]?.prefix).toBe(token.slice(0, 18));
    expect(listed[0]?.prefix).not.toBe('prime_pa');
  });
});