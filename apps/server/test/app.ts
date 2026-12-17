import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pino, type Logger } from 'pino';
import type { Hono } from 'hono';
import { SOURCE_URL, type Config } from '../src/config.ts';
import { settableClock, type SettableClock } from '../src/clock.ts';
import { ensureSecretKey } from '../src/crypto/secret.ts';
import { createEventBus } from '../src/events/bus.ts';
import { createApp } from '../src/http/app.ts';
import type { Deps } from '../src/services/context.ts';
import { createTestDb, type TestDb } from './harness.ts';

export interface TestApp {
  app: Hono;
  deps: Deps;
  db: TestDb;
  backend: 'sqlite' | 'postgres';
  clock: SettableClock;
  close(): Promise<void>;
}

function testConfig(): Config {
  return {
    nodeEnv: 'test',
    port: 0,
    dataDir: mkdtempSync(join(tmpdir(), 'prime-cfg-')),
    databaseUrl: '',
    publicUrl: 'http://localhost:8080',
    trustProxy: false,
    logLevel: 'silent',
    sourceUrl: SOURCE_URL,
    notifyAllowPrivate: false,
    PRIME_PORT: 0,
  };
}

/** Boot a full app over a fresh test database (sqlite or DB=postgres). */
export async function createTestApp(overrides: Partial<Config> = {}): Promise<TestApp> {
  const db = await createTestDb();
  const clock = settableClock();
  const logger: Logger = pino({ level: 'silent' });
  const keys = ensureSecretKey({ dataDir: testConfig().dataDir });
  const config = { ...testConfig(), ...overrides };
  const deps: Deps = {
    config,
    db: db.db,
    backend: db.backend,
    location: db.location,
    clock: clock.clock,
    logger,
    bus: createEventBus(),
    keys,
  };
  const app = createApp(deps);
  return {
    app,
    deps,
    db,
    backend: db.backend,
    clock,
    close: async () => {
      await db.close();
    },
  };
}

/** Extract the session cookie value from a response's Set-Cookie. */
export function sessionCookie(res: Response): string | undefined {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return undefined;
  const m = setCookie.match(/prime_session=([^;]+)/);
  return m?.[1];
}

export interface JsonResult {
  status: number;
  body: unknown;
  headers: Headers;
}

/** Convenience: build a request and parse a JSON response body. */
export async function jsonReq(
  app: Hono,
  path: string,
  init: RequestInit = {},
  headers: Record<string, string> = {},
): Promise<JsonResult> {
  const res = await app.request(path, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> | undefined) } });
  let body: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return { status: res.status, body, headers: res.headers };
}

export function cookieHeaders(cookie: string | undefined): Record<string, string> {
  return cookie ? { cookie: `prime_session=${cookie}` } : {};
}

const SETUP_BODY = {
  instanceName: 'Test Instance',
  registrationMode: 'invite' as const,
  admin: { name: 'Admin', email: 'admin@example.com', password: 'password12345' },
};

export interface SetupResult {
  cookie: string;
  adminId: string;
  email: string;
}

/** Perform first-run `/setup` and return the admin session cookie + id. */
export async function setupInstance(app: Hono): Promise<SetupResult> {
  const res = await app.request('/api/v1/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
    body: JSON.stringify({ ...SETUP_BODY, setupToken: 'prime-test-setup' }),
  });
  if (res.status !== 200) {
    throw new Error(`setup failed: ${res.status} ${await res.text()}`);
  }
  const body = (await res.json()) as { user: { id: string; email: string } };
  const cookie = sessionCookie(res);
  if (!cookie) throw new Error('setup did not issue a session cookie');
  return {
    cookie,
    adminId: body.user.id,
    email: body.user.email,
  };
}

/** Insert a PAT for a user and return the full bearer token. */
export async function createPat(
  db: TestDb,
  userId: string,
  scope: 'read' | 'rw',
  name = 'test-pat',
): Promise<string> {
  const { generatePat } = await import('../src/crypto/tokens.ts');
  const { systemRepos } = await import('../src/repos/index.ts');
  const { newId } = await import('@prime/contracts');
  const pat = generatePat();
  await systemRepos(db.db).apiTokens.insert({
    id: newId(),
    userId,
    name,
    scope,
    tokenHash: pat.tokenHash,
    prefix: pat.prefix,
  });
  return pat.token;
}