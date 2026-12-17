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

async function adminReq(
  adminCookie: string,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  return app.request(path, {
    ...init,
    headers: {
      ...cookieHeaders(adminCookie),
      'X-Prime-Client': 'web',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers as Record<string, string> | undefined),
    },
  });
}

describe('admin users', () => {
  it('lists users with only the admin-visible fields', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await adminReq(s.cookie, '/api/v1/admin/users');
    expect(res.status).toBe(200);
    const users = (await res.json()) as Record<string, unknown>[];
    expect(users.length).toBeGreaterThanOrEqual(1);
    const expectedKeys = [
      'id',
      'email',
      'name',
      'role',
      'status',
      'avatarColor',
      'createdAt',
      'lastActiveAt',
      'deletionRequestedAt',
    ];
    for (const u of users) {
      expect(Object.keys(u).sort()).toEqual([...expectedKeys].sort());
    }
  });

  it('patches role/status', async () => {
    await fresh();
    const s = await setupInstance(app);
    const sys = systemRepos(t.db.db);
    const u = await sys.users.insert({
      email: 'junior@example.com',
      name: 'Junior',
      passwordHash: 'x',
    });
    const res = await adminReq(s.cookie, `/api/v1/admin/users/${u.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: 'admin', status: 'disabled' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { role: string; status: string };
    expect(body.role).toBe('admin');
    expect(body.status).toBe('disabled');
  });

  it('404 on unknown user', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await adminReq(s.cookie, '/api/v1/admin/users/00000000-0000-7000-8000-000000000000', {
      method: 'PATCH',
      body: JSON.stringify({ role: 'user' }),
    });
    expect(res.status).toBe(404);
  });

  it('last-admin protection: 409 when demoting/deleting the sole admin', async () => {
    await fresh();
    const s = await setupInstance(app);
    const demote = await adminReq(s.cookie, `/api/v1/admin/users/${s.adminId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: 'user' }),
    });
    expect(demote.status).toBe(409);
    const del = await adminReq(s.cookie, `/api/v1/admin/users/${s.adminId}`, { method: 'DELETE' });
    expect(del.status).toBe(409);
  });

  it('allows removing an admin when another active admin exists', async () => {
    await fresh();
    const s = await setupInstance(app);
    const sys = systemRepos(t.db.db);
    const u = await sys.users.insert({
      email: 'admin2@example.com',
      name: 'Admin2',
      passwordHash: 'x',
      role: 'admin',
    });
    const res = await adminReq(s.cookie, `/api/v1/admin/users/${s.adminId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: 'user' }),
    });
    expect(res.status).toBe(200);
    void u;
  });

  it('hard-deletes a user and cascades', async () => {
    await fresh();
    const s = await setupInstance(app);
    const sys = systemRepos(t.db.db);
    const u = await sys.users.insert({
      email: 'victim@example.com',
      name: 'Victim',
      passwordHash: 'x',
    });
    const del = await adminReq(s.cookie, `/api/v1/admin/users/${u.id}`, { method: 'DELETE' });
    expect(del.status).toBe(200);
    expect(await sys.users.findById(u.id)).toBeNull();
  });

  it('restores a pending-deletion user', async () => {
    await fresh();
    const s = await setupInstance(app);
    const sys = systemRepos(t.db.db);
    const u = await sys.users.insert({
      email: 'leaver@example.com',
      name: 'Leaver',
      passwordHash: 'x',
      status: 'pending_deletion',
      deletionRequestedAt: Date.now(),
    });
    const res = await adminReq(s.cookie, `/api/v1/admin/users/${u.id}/restore`, { method: 'POST' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; deletionRequestedAt: unknown };
    expect(body.status).toBe('active');
    expect(body.deletionRequestedAt).toBeNull();
  });
});

describe('admin invites', () => {
  it('creates (URL shown once), lists status without the URL, and deletes', async () => {
    await fresh();
    const s = await setupInstance(app);
    const create = await adminReq(s.cookie, '/api/v1/admin/invites', {
      method: 'POST',
      body: JSON.stringify({ expiresIn: '7d' }),
    });
    expect(create.status).toBe(200);
    const { url } = (await create.json()) as { url: string };
    expect(url).toMatch(/\/invite\//);

    const list = await adminReq(s.cookie, '/api/v1/admin/invites');
    const invites = (await list.json()) as { id: string; url: string | null; usedAt: unknown }[];
    // The raw URL is only returned once, at creation — the list never exposes it.
    expect(invites.length).toBe(1);
    expect(invites[0]?.url).toBeNull();

    const id = invites[0]?.id;
    if (!id) throw new Error('created invite not found in list');
    const del = await adminReq(s.cookie, `/api/v1/admin/invites/${id}`, { method: 'DELETE' });
    expect(del.status).toBe(200);
  });

  it('accepting an invite with an existing email returns a clear 409, not a sign-in failure', async () => {
    await fresh();
    const s = await setupInstance(app);
    const create = await adminReq(s.cookie, '/api/v1/admin/invites', {
      method: 'POST',
      body: JSON.stringify({ expiresIn: '24h' }),
    });
    const { url } = (await create.json()) as { url: string };
    const token = url.split('/invite/')[1] ?? '';

    const res = await app.request(`/api/v1/auth/invite/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ name: 'Duplicate', email: s.email, password: 'password12345' }),
    });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('conflict');
    expect(body.error.message).toMatch(/already exists/i);
  });
});

describe('admin instance', () => {
  it('GET returns backend/location/version/name/mode', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await adminReq(s.cookie, '/api/v1/admin/instance');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      dbBackend: string;
      dbLocation: string;
      version: string;
      name: string;
      registrationMode: string;
    };
    expect(['sqlite', 'postgres']).toContain(body.dbBackend);
    expect(typeof body.dbLocation).toBe('string');
    expect(typeof body.version).toBe('string');
    expect(body.name).toBe('Test Instance');
    expect(body.registrationMode).toBe('invite');
  });

  it('PATCH updates name and registration mode', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await adminReq(s.cookie, '/api/v1/admin/instance', {
      method: 'PATCH',
      body: JSON.stringify({ name: 'Renamed', registrationMode: 'open' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { name: string; registrationMode: string };
    expect(body.name).toBe('Renamed');
    expect(body.registrationMode).toBe('open');
  });
});

describe('admin auth isolation', () => {
  it('requires admin role', async () => {
    await fresh();
    const sys = systemRepos(t.db.db);
    const u = await sys.users.insert({
      email: 'user@example.com',
      name: 'User',
      passwordHash: 'x',
    });
    // login as the plain user
    const { hashPassword } = await import('../../src/services/auth/authService.ts');
    await sys.users.update(u.id, { passwordHash: await hashPassword('password12345') });
    const login = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ email: 'user@example.com', password: 'password12345' }),
    });
    const cookie = (login.headers.get('set-cookie') ?? '').match(/prime_session=([^;]+)/)?.[1];
    const res = await adminReq(cookie ?? '', '/api/v1/admin/users');
    expect(res.status).toBe(403);
  });
});