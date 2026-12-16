import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { systemRepos } from '../../src/repos/index.ts';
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

function tokenFromUrl(url: string): string {
  const m = url.match(/\/(?:invite|reset)\/([^/]+)$/);
  const token = m?.[1];
  if (!token) throw new Error(`no token in url: ${url}`);
  return token;
}

async function createInvite(adminCookie: string, expiresIn: '24h' | '7d' | 'never' = '24h') {
  const res = await app.request('/api/v1/admin/invites', {
    method: 'POST',
    headers: { ...cookieHeaders(adminCookie), 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
    body: JSON.stringify({ expiresIn }),
  });
  const body = (await res.json()) as { url: string };
  return { res, url: body.url, token: tokenFromUrl(body.url) };
}

describe('register', () => {
  it('rejects registration when not open', async () => {
    await fresh();
    await setupInstance(app);
    const res = await app.request('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ name: 'N', email: 'n@example.com', password: 'password12345' }),
    });
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('registration_closed');
  });

  it('allows registration in open mode', async () => {
    await fresh();
    await setupInstance(app);
    await systemRepos(t.db.db).instanceKv.set('registration_mode', 'open');
    const res = await app.request('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ name: 'Rex', email: 'rex@example.com', password: 'password12345' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { email: string; role: string } };
    expect(body.user.email).toBe('rex@example.com');
    expect(body.user.role).toBe('user');
  });
});

describe('invite accept', () => {
  it('info + accept an invite creates an account and session', async () => {
    await fresh();
    const s = await setupInstance(app);
    const { token } = await createInvite(s.cookie);

    const info = (await (await app.request(`/api/v1/auth/invite/${token}`)).json()) as {
      valid: boolean;
      inviterName: string | null;
      instanceName: string;
    };
    expect(info.valid).toBe(true);
    expect(info.inviterName).toBe('Admin');
    expect(info.instanceName).toBe('Test Instance');

    const res = await app.request(`/api/v1/auth/invite/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ name: 'Ivy', email: 'ivy@example.com', password: 'password12345' }),
    });
    expect(res.status).toBe(200);
    const me = (await res.json()) as { user: { email: string; role: string } };
    expect(me.user.email).toBe('ivy@example.com');
    expect(me.user.role).toBe('user');
  });

  it('410 token_invalid when the invite is already used', async () => {
    await fresh();
    const s = await setupInstance(app);
    const { token } = await createInvite(s.cookie);
    await app.request(`/api/v1/auth/invite/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ name: 'Ivy', email: 'ivy@example.com', password: 'password12345' }),
    });
    const res = await app.request(`/api/v1/auth/invite/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ name: 'Ivy2', email: 'ivy2@example.com', password: 'password12345' }),
    });
    expect(res.status).toBe(410);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('token_invalid');
  });

  it('410 token_invalid when the invite is revoked', async () => {
    await fresh();
    const s = await setupInstance(app);
    const { token } = await createInvite(s.cookie);
    // list invites and delete the one matching our token
    const list = (await (
      await app.request('/api/v1/admin/invites', { headers: cookieHeaders(s.cookie) })
    ).json()) as { id: string; url: string }[];
    const match = list.find((i) => i.url.endsWith(token));
    expect(match).toBeTruthy();
    if (!match) throw new Error('revoked invite not found in list');
    const del = await app.request(`/api/v1/admin/invites/${match.id}`, {
      method: 'DELETE',
      headers: { ...cookieHeaders(s.cookie), 'X-Prime-Client': 'web' },
    });
    expect(del.status).toBe(200);
    const res = await app.request(`/api/v1/auth/invite/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ name: 'Ivy', email: 'ivy@example.com', password: 'password12345' }),
    });
    expect(res.status).toBe(410);
  });

  it('410 token_invalid when the invite is expired', async () => {
    await fresh();
    const s = await setupInstance(app);
    const { token } = await createInvite(s.cookie, '24h');
    // advance the clock beyond the 24h TTL
    t.clock.advance(25 * 60 * 60 * 1000);
    const res = await app.request(`/api/v1/auth/invite/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ name: 'Ivy', email: 'ivy@example.com', password: 'password12345' }),
    });
    expect(res.status).toBe(410);
  });
});

describe('reset', () => {
  it('validates, resets the password, and revokes sessions', async () => {
    await fresh();
    const s = await setupInstance(app);
    // create a plain user with a real password hash + an active session
    const { hashPassword } = await import('../../src/services/auth/authService.ts');
    const { sha256Hex, randomToken } = await import('../../src/crypto/tokens.ts');
    const sys = systemRepos(t.db.db);
    const rex = await sys.users.insert({
      email: 'rex@example.com',
      name: 'Rex',
      passwordHash: await hashPassword('password12345'),
    });
    const sessionToken = randomToken(32);
    await sys.sessions.insert({
      id: sha256Hex(sessionToken),
      userId: rex.id,
      expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
    });
    const rexCookie = sessionToken;

    const resetRes = await app.request(`/api/v1/admin/users/${rex.id}/reset-link`, {
      method: 'POST',
      headers: { ...cookieHeaders(s.cookie), 'X-Prime-Client': 'web' },
    });
    const { url } = (await resetRes.json()) as { url: string };
    const token = tokenFromUrl(url);

    const info = (await (await app.request(`/api/v1/auth/reset/${token}`)).json()) as { valid: boolean };
    expect(info.valid).toBe(true);

    const doReset = await app.request(`/api/v1/auth/reset/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ password: 'new-password-99' }),
    });
    expect(doReset.status).toBe(200);

    // old session revoked
    const me = await app.request('/api/v1/auth/me', { headers: { cookie: `prime_session=${rexCookie}` } });
    expect(me.status).toBe(401);
    // old password fails, new works
    const oldLogin = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ email: 'rex@example.com', password: 'password12345' }),
    });
    expect(oldLogin.status).toBe(401);
    const newLogin = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ email: 'rex@example.com', password: 'new-password-99' }),
    });
    expect(newLogin.status).toBe(200);
  });
});