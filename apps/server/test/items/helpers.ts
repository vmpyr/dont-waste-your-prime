import type { Hono } from 'hono';
import { newId } from '@prime/contracts';
import { hashPassword } from '../../src/services/auth/authService.ts';
import { systemRepos } from '../../src/repos/index.ts';
import { cookieHeaders, sessionCookie, type JsonResult, type TestApp } from '../app.ts';

/** Authenticated JSON request helper (cookie + web client header). */
export async function api(
  app: Hono,
  cookie: string,
  method: string,
  path: string,
  payload?: unknown,
  headers: Record<string, string> = {},
): Promise<JsonResult> {
  const init: RequestInit = { method, headers: { ...headers } };
  if (payload !== undefined) {
    init.body = JSON.stringify(payload);
    init.headers = { ...init.headers, 'Content-Type': 'application/json' };
  }
  const res = await app.request(path, {
    ...init,
    headers: { ...cookieHeaders(cookie), 'X-Prime-Client': 'web', ...(init.headers as Record<string, string>) },
  });
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  return { status: res.status, body: parsed, headers: res.headers };
}

export async function createSpace(app: Hono, cookie: string, overrides: Record<string, unknown> = {}): Promise<string> {
  const res = await api(app, cookie, 'POST', '/api/v1/spaces', {
    id: newId(),
    kind: 'calendar',
    name: 'Test Space',
    color: 'blue',
    icon: 'inbox',
    ...overrides,
  });
  if (res.status !== 200) throw new Error(`createSpace failed: ${res.status} ${JSON.stringify(res.body)}`);
  return (res.body as { id: string }).id;
}

export async function createTask(
  app: Hono,
  cookie: string,
  spaceId: string,
  overrides: Record<string, unknown> = {},
): Promise<{ id: string; body: Record<string, unknown> }> {
  const body = { id: newId(), spaceId, title: 'Test task', ...overrides };
  const res = await api(app, cookie, 'POST', '/api/v1/tasks', body);
  if (res.status !== 200) throw new Error(`createTask failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { id: (res.body as { id: string }).id, body: res.body as Record<string, unknown> };
}

export async function createEvent(
  app: Hono,
  cookie: string,
  spaceId: string,
  overrides: Record<string, unknown> = {},
): Promise<{ id: string; body: Record<string, unknown> }> {
  const body: Record<string, unknown> = {
    id: newId(),
    spaceId,
    title: 'Test event',
    tz: 'UTC',
    startAt: Date.parse('2026-12-16T10:00:00Z'),
    endAt: Date.parse('2026-12-16T11:00:00Z'),
    ...overrides,
  };
  // all-day / floating events carry dates or local datetimes instead of instants
  if (body.allDay || body.floating) {
    delete body.startAt;
    delete body.endAt;
  }
  const res = await api(app, cookie, 'POST', '/api/v1/events', body);
  if (res.status !== 200) throw new Error(`createEvent failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { id: (res.body as { id: string }).id, body: res.body as Record<string, unknown> };
}

/** Create a second active user (bypasses invite flow) and log them in. */
export async function registerUser(
  t: TestApp,
  email = 'second@example.com',
): Promise<{ cookie: string; id: string }> {
  const passwordHash = await hashPassword('password12345');
  const user = await systemRepos(t.deps.db).users.insert({ email, name: 'Second', passwordHash });
  const res = await t.app.request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
    body: JSON.stringify({ email, password: 'password12345' }),
  });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${await res.text()}`);
  const cookie = sessionCookie(res);
  if (!cookie) throw new Error('no session cookie');
  return { cookie, id: user.id };
}

export { hashPassword };
