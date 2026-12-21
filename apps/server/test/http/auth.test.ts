import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { systemRepos } from '../../src/repos/index.ts';
import { createTestApp, cookieHeaders, setupInstance, sessionCookie, type TestApp } from '../app.ts';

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

async function login(email: string, password: string, headers: Record<string, string> = {}) {
  return app.request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web', ...headers },
    body: JSON.stringify({ email, password }),
  });
}

describe('login', () => {
  it('succeeds and issues a session cookie', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await login(s.email, 'password12345');
    expect(res.status).toBe(200);
    expect(sessionCookie(res)).toBeTruthy();
    const body = (await res.json()) as { user: { email: string }; settings: unknown };
    expect(body.user.email).toBe(s.email);
    expect(body.settings).toBeTruthy();
  });

  it('stamps lastActiveAt on login so newly active users never read "never"', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await login(s.email, 'password12345');
    expect(res.status).toBe(200);
    const user = await systemRepos(t.db.db).users.findById(s.adminId);
    expect(user?.lastActiveAt).not.toBeNull();
  });

  it('returns a generic 401 on wrong password', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await login(s.email, 'wrong-password');
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('unauthenticated');
    expect(body.error.message.toLowerCase()).toContain('invalid email or password');
  });

  it('progressively backs off and returns 429 + Retry-After', async () => {
    await fresh();
    await setupInstance(app);
    // 6 failures on the same non-existent email (fast — no argon2 verify).
    for (let i = 0; i < 6; i++) {
      const r = await login('ghost@example.com', 'whatever');
      expect(r.status).toBe(401);
    }
    const res = await login('ghost@example.com', 'whatever');
    expect(res.status).toBe(429);
    const retryAfter = res.headers.get('retry-after');
    expect(retryAfter).toBeTruthy();
    expect(Number(retryAfter)).toBeGreaterThan(0);
    const body = (await res.json()) as { error: { code: string; details: { retryAfter?: number } } };
    expect(body.error.code).toBe('rate_limited');
    // the body must carry the same retryAfter as the header (web client can't read headers)
    expect(body.error.details.retryAfter).toBe(Number(retryAfter));
  });
});

describe('pending deletion', () => {
  it('refuses login with the scheduled-deletion message', async () => {
    await fresh();
    await setupInstance(app);
    const { hashPassword } = await import('../../src/services/auth/authService.ts');
    const sys = systemRepos(t.db.db);
    const u = await sys.users.insert({
      email: 'leaver@example.com',
      name: 'Leaver',
      passwordHash: await hashPassword('password12345'),
      status: 'pending_deletion',
      deletionRequestedAt: Date.now(),
    });
    const res = await login(u.email, 'password12345');
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('forbidden');
    expect(body.error.message).toMatch(/scheduled for deletion/i);
  });
});

describe('CSRF', () => {
  it('rejects cookie-authenticated non-GET without X-Prime-Client', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await app.request('/api/v1/admin/invites', {
      method: 'POST',
      headers: { ...cookieHeaders(s.cookie), 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresIn: '24h' }),
    });
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('forbidden');
  });

  it('allows cookie-authenticated non-GET with X-Prime-Client: web', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await app.request('/api/v1/admin/invites', {
      method: 'POST',
      headers: {
        ...cookieHeaders(s.cookie),
        'Content-Type': 'application/json',
        'X-Prime-Client': 'web',
      },
      body: JSON.stringify({ expiresIn: '24h' }),
    });
    expect(res.status).toBe(200);
  });
});

describe('me / logout', () => {
  it('GET /auth/me returns user + settings for an authenticated session', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await app.request('/api/v1/auth/me', { headers: cookieHeaders(s.cookie) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { id: string }; settings: unknown };
    expect(body.user.id).toBe(s.adminId);
    expect(body.settings).toBeTruthy();
  });

  it('401s without a session', async () => {
    await fresh();
    const res = await app.request('/api/v1/auth/me');
    expect(res.status).toBe(401);
  });

  it('logout revokes the session', async () => {
    await fresh();
    const s = await setupInstance(app);
    const out = await app.request('/api/v1/auth/logout', {
      method: 'POST',
      headers: { ...cookieHeaders(s.cookie), 'X-Prime-Client': 'web' },
    });
    expect(out.status).toBe(200);
    const me = await app.request('/api/v1/auth/me', { headers: cookieHeaders(s.cookie) });
    expect(me.status).toBe(401);
  });
});

describe('profile', () => {
  it('PATCH /auth/me updates name and avatar color; email stays read-only', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await app.request('/api/v1/auth/me', {
      method: 'PATCH',
      headers: {
        ...cookieHeaders(s.cookie),
        'Content-Type': 'application/json',
        'X-Prime-Client': 'web',
      },
      body: JSON.stringify({ name: 'Renamed Admin', avatarColor: 'teal' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { name: string; avatarColor: string; email: string }; settings: unknown };
    expect(body.user.name).toBe('Renamed Admin');
    expect(body.user.avatarColor).toBe('teal');
    expect(body.user.email).toBe(s.email);
    expect(body.settings).toBeTruthy();
  });

  it('PATCH /auth/me rejects an invalid avatar color', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await app.request('/api/v1/auth/me', {
      method: 'PATCH',
      headers: {
        ...cookieHeaders(s.cookie),
        'Content-Type': 'application/json',
        'X-Prime-Client': 'web',
      },
      body: JSON.stringify({ avatarColor: 'chartreuse' }),
    });
    expect(res.status).toBe(422);
  });

  it('PATCH /auth/me accepts a custom hex avatar color', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await app.request('/api/v1/auth/me', {
      method: 'PATCH',
      headers: {
        ...cookieHeaders(s.cookie),
        'Content-Type': 'application/json',
        'X-Prime-Client': 'web',
      },
      body: JSON.stringify({ avatarColor: '#FF5500' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { avatarColor: string } };
    expect(body.user.avatarColor).toBe('#FF5500');
  });
});

describe('change password', () => {
  it('changes password, revokes sessions, and re-issues a session', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await app.request('/api/v1/auth/password', {
      method: 'POST',
      headers: {
        ...cookieHeaders(s.cookie),
        'Content-Type': 'application/json',
        'X-Prime-Client': 'web',
      },
      body: JSON.stringify({ current: 'password12345', next: 'new-password-42' }),
    });
    expect(res.status).toBe(200);
    // old password no longer works; new one does
    const oldLogin = await login(s.email, 'password12345');
    expect(oldLogin.status).toBe(401);
    const newLogin = await login(s.email, 'new-password-42');
    expect(newLogin.status).toBe(200);
  });

  it('rejects a wrong current password', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await app.request('/api/v1/auth/password', {
      method: 'POST',
      headers: {
        ...cookieHeaders(s.cookie),
        'Content-Type': 'application/json',
        'X-Prime-Client': 'web',
      },
      body: JSON.stringify({ current: 'nope', next: 'new-password-42' }),
    });
    expect(res.status).toBe(403);
  });
});