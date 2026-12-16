import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import type { ExportData } from '@prime/contracts';
import { DEFAULT_SETTINGS } from '@prime/contracts';
import { createTestApp, setupInstance, jsonReq, cookieHeaders, type TestApp } from '../app.ts';
import { runSampleSeed } from '../../src/seed/index.ts';
import { hashPassword } from '../../src/services/auth/authService.ts';
import { repos, systemRepos } from '../../src/repos/index.ts';

let app: Hono;
let t: TestApp;
let mayaCookie: string;
let freshCookie: string;

async function seed(): Promise<void> {
  t = await createTestApp();
  app = t.app;
  await setupInstance(app);
  await runSampleSeed(t.deps, { now: '2026-12-16T15:12:00+01:00' });

  const login = async (email: string): Promise<string> => {
    const res = await jsonReq(app, '/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ email, password: 'prime-sample-pass' }),
    });
    expect(res.status).toBe(200);
    return (res.headers.get('set-cookie') ?? '').match(/prime_session=([^;]+)/)?.[1] ?? '';
  };

  mayaCookie = await login('maya@example.com');

  // A brand-new account (no data) for merge-import assertions.
  const pw = await hashPassword('prime-sample-pass');
  const user = await systemRepos(t.deps.db).users.insert({ email: 'fresh@example.com', name: 'Fresh User', passwordHash: pw });
  await repos({ db: t.db.db, userId: user.id }).settings.update(DEFAULT_SETTINGS);
  freshCookie = await login('fresh@example.com');
}

const auth = (cookie: string): Record<string, string> => ({ ...cookieHeaders(cookie), 'X-Prime-Client': 'web' });

afterEach(async () => {
  await t?.close();
});

describe('GET /export', () => {
  it('returns the full export envelope for the seeded account', async () => {
    await seed();
    const res = await jsonReq(app, '/api/v1/export', {}, auth(mayaCookie));
    expect(res.status).toBe(200);
    const data = res.body as ExportData;
    expect(data.format).toBe('prime-export');
    expect(data.version).toBe(1);
    expect(data.spaces).toHaveLength(5);
    expect(data.projects).toHaveLength(3);
    expect(data.events).toHaveLength(5);
    expect(data.routines).toHaveLength(4);
    expect(data.blocks).toHaveLength(2);
    expect(data.weeklyReports.length).toBeGreaterThanOrEqual(5);
    expect(data.settings.timezone).toBe('Europe/Berlin');
  });
});

describe('POST /import/json', () => {
  it('previews counts, merges into a fresh account, then 409s on a second import', async () => {
    await seed();
    const exportRes = await jsonReq(app, '/api/v1/export', {}, auth(mayaCookie));
    const data = exportRes.body as ExportData;

    const preview = await jsonReq(app, '/api/v1/import/json/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth(freshCookie) },
      body: JSON.stringify({ data }),
    });
    expect(preview.status).toBe(200);
    const counts = (preview.body as { counts: Record<string, number> }).counts;
    expect(counts.spaces).toBe(5);
    expect(counts.tasks).toBeGreaterThan(0);
    expect(counts.events).toBe(5);

    const imported = await jsonReq(app, '/api/v1/import/json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth(freshCookie) },
      body: JSON.stringify({ data }),
    });
    expect(imported.status).toBe(200);
    const got = (imported.body as { imported: Record<string, number> }).imported;
    expect(got).toEqual(counts);

    // The fresh account now has data → a second merge import is refused.
    const again = await jsonReq(app, '/api/v1/import/json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth(freshCookie) },
      body: JSON.stringify({ data }),
    });
    expect(again.status).toBe(409);

    // Ids were remapped: the fresh account's spaces differ from Maya's.
    const freshSpaces = await jsonReq(app, '/api/v1/spaces', {}, auth(freshCookie));
    expect((freshSpaces.body as Array<{ id: string }>)).toHaveLength(5);
    const mayaSpaces = await jsonReq(app, '/api/v1/spaces', {}, auth(mayaCookie));
    const freshIds = new Set((freshSpaces.body as Array<{ id: string }>).map((s) => s.id));
    const mayaIds = new Set((mayaSpaces.body as Array<{ id: string }>).map((s) => s.id));
    expect([...freshIds].some((id) => mayaIds.has(id))).toBe(false);
  });

  it('mode=replace wipes existing data first and imports', async () => {
    await seed();
    const exportRes = await jsonReq(app, '/api/v1/export', {}, auth(mayaCookie));
    const data = exportRes.body as ExportData;

    await jsonReq(app, '/api/v1/import/json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth(freshCookie) },
      body: JSON.stringify({ data }),
    });

    const replace = await jsonReq(app, '/api/v1/import/json?mode=replace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth(freshCookie) },
      body: JSON.stringify({ data }),
    });
    expect(replace.status).toBe(200);
    const counts = (replace.body as { imported: Record<string, number> }).imported;
    expect(counts.spaces).toBe(5);
    expect(counts.tasks).toBeGreaterThan(0);

    // Only one copy of each collection exists.
    const spaces = await jsonReq(app, '/api/v1/spaces', {}, auth(freshCookie));
    expect((spaces.body as Array<{ id: string }>)).toHaveLength(5);
  });
});
