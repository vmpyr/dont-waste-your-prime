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
  const user = await systemRepos(t.deps.db).users.insert({
    email: 'fresh@example.com',
    name: 'Fresh User',
    passwordHash: pw,
  });
  await repos({ db: t.db.db, userId: user.id }).settings.update(DEFAULT_SETTINGS);
  freshCookie = await login('fresh@example.com');
}

const auth = (cookie: string): Record<string, string> => ({
  ...cookieHeaders(cookie),
  'X-Prime-Client': 'web',
});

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

  it('never includes ICS feed tokens or other secrets', async () => {
    await seed();
    // Give the account every real feed secret, then confirm none leak out.
    const maya = await systemRepos(t.deps.db).users.findByEmail('maya@example.com');
    await repos({ db: t.db.db, userId: maya?.id ?? '' }).settings.update({
      ...(await repos({ db: t.db.db, userId: maya?.id ?? '' }).settings.get()),
      icsAllToken: 'all-feed-token-xyz',
    });
    const spaces = await repos({ db: t.db.db, userId: maya?.id ?? '' }).spaces.list();
    const first = spaces[0];
    if (!first) throw new Error('seed has no spaces');
    await repos({ db: t.db.db, userId: maya?.id ?? '' }).spaces.update(first.id, {
      icsToken: 'space-feed-token-xyz',
    });
    const res = await jsonReq(app, '/api/v1/export', {}, auth(mayaCookie));
    expect(res.status).toBe(200);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('icsAllToken');
    expect(text).not.toContain('icsToken');
    expect(text).not.toContain('all-feed-token-xyz');
    expect(text).not.toContain('space-feed-token-xyz');
    const data = res.body as ExportData;
    expect(data.spaces.every((s) => !('icsToken' in s))).toBe(true);
    expect('icsAllToken' in data.settings).toBe(false);
  });
});

describe('POST /import/json', () => {
  it('previews counts and merges into a fresh account, remapping ids', async () => {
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

    // Ids were remapped: the fresh account's spaces differ from Maya's.
    const freshSpaces = await jsonReq(app, '/api/v1/spaces', {}, auth(freshCookie));
    expect(freshSpaces.body as Array<{ id: string }>).toHaveLength(5);
    const mayaSpaces = await jsonReq(app, '/api/v1/spaces', {}, auth(mayaCookie));
    const freshIds = new Set((freshSpaces.body as Array<{ id: string }>).map((s) => s.id));
    const mayaIds = new Set((mayaSpaces.body as Array<{ id: string }>).map((s) => s.id));
    expect([...freshIds].some((id) => mayaIds.has(id))).toBe(false);
  });

  it('a second merge adds the import alongside existing data (no 409)', async () => {
    await seed();
    const exportRes = await jsonReq(app, '/api/v1/export', {}, auth(mayaCookie));
    const data = exportRes.body as ExportData;

    const first = await jsonReq(app, '/api/v1/import/json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth(freshCookie) },
      body: JSON.stringify({ data }),
    });
    expect(first.status).toBe(200);

    // The fresh account now has data; a second merge import must still work.
    const again = await jsonReq(app, '/api/v1/import/json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth(freshCookie) },
      body: JSON.stringify({ data }),
    });
    expect(again.status).toBe(200);
    const againCounts = (again.body as { imported: Record<string, number> }).imported;
    expect(againCounts.spaces).toBe(5);

    const spaces = await jsonReq(app, '/api/v1/spaces', {}, auth(freshCookie));
    expect(spaces.body as Array<{ id: string }>).toHaveLength(10);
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
    expect(spaces.body as Array<{ id: string }>).toHaveLength(5);
  });

  it('drops rows whose references point outside the import (no cross-tenant FKs)', async () => {
    await seed();
    // Maya's own data — but one task is rewired to a foreign space and one
    // activity entry to a foreign task, plus a task pointing at Maya's space id
    // verbatim (that id is remapped, never reused).
    const exportRes = await jsonReq(app, '/api/v1/export', {}, auth(mayaCookie));
    const data = exportRes.body as ExportData;
    const foreign = '11111111-1111-7111-8111-111111111111';
    const task = data.tasks[0];
    if (task) task.spaceId = foreign;
    data.taskActivity.push({
      id: '22222222-2222-7222-8222-222222222222',
      taskId: foreign,
      at: Date.now(),
      kind: 'created',
      data: null,
    });

    const imported = await jsonReq(app, '/api/v1/import/json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth(freshCookie) },
      body: JSON.stringify({ data }),
    });
    expect(imported.status).toBe(200);
    const got = (imported.body as { imported: Record<string, number> }).imported;
    expect(got.spaces).toBe(data.spaces.length);
    expect(got.tasks).toBe(data.tasks.length - 1);

    // No stored row may reference the foreign ids.
    const freshUser = await systemRepos(t.deps.db).users.findByEmail('fresh@example.com');
    const freshId = freshUser?.id ?? '';
    const allTasks = await repos({ db: t.db.db, userId: freshId }).tasks.list();
    expect(allTasks.some((x) => x.spaceId === foreign)).toBe(false);
    const activity = await t.db.db
      .selectFrom('task_activity')
      .select('task_id')
      .where('user_id', '=', freshId)
      .execute();
    expect(activity.some((a) => a.task_id === foreign)).toBe(false);
  });
});
