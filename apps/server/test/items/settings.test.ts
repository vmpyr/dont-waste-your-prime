import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { newId } from '@prime/contracts';
import { createTestApp, setupInstance, type TestApp } from '../app.ts';
import { api, createSpace } from './helpers.ts';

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

describe('settings', () => {
  it('GET /settings returns defaults', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await api(app, s.cookie, 'GET', '/api/v1/settings');
    expect(res.status).toBe(200);
    const body = res.body as Record<string, unknown>;
    expect(body.timezone).toBe('UTC');
    expect(body.granularityMin).toBe(15);
  });

  it('PATCH merges partial settings and bumps version', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await api(app, s.cookie, 'PATCH', '/api/v1/settings', { theme: 'dark' });
    expect(res.status).toBe(200);
    const body = res.body as Record<string, unknown>;
    expect(body.theme).toBe('dark');
    expect(body.timezone).toBe('UTC');
    // the stored version row is bumped on every patch
    const { settingsRepo } = await import('../../src/repos/settings.ts');
    const meta = await settingsRepo({ db: t.deps.db, userId: s.adminId }).getWithMeta();
    expect(meta?.version).toBe(2);
  });

  it('PATCH with an old baseVersion returns the conflict header', async () => {
    await fresh();
    const s = await setupInstance(app);
    await api(app, s.cookie, 'PATCH', '/api/v1/settings', { theme: 'light' });
    const res = await api(app, s.cookie, 'PATCH', '/api/v1/settings', { theme: 'dark', baseVersion: 0 });
    expect(res.headers.get('x-prime-conflict')).toBe('overwritten');
  });

  it('explicit weekStart/hour12 mirror into resolvedLocale for server consumers', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await api(app, s.cookie, 'PATCH', '/api/v1/settings', { weekStart: 7, hour12: true });
    expect(res.status).toBe(200);
    const body = res.body as { weekStart: number; hour12: boolean; resolvedLocale: { weekStart: number; hour12: boolean } };
    expect(body.weekStart).toBe(7);
    expect(body.hour12).toBe(true);
    expect(body.resolvedLocale.weekStart).toBe(7);
    expect(body.resolvedLocale.hour12).toBe(true);
  });

  it('auto (null) weekStart keeps the resolved locale untouched', async () => {
    await fresh();
    const s = await setupInstance(app);
    await api(app, s.cookie, 'PATCH', '/api/v1/settings', { resolvedLocale: { weekStart: 5, hour12: false } });
    const res = await api(app, s.cookie, 'PATCH', '/api/v1/settings', { weekStart: null });
    expect(res.status).toBe(200);
    const body = res.body as { weekStart: number | null; resolvedLocale: { weekStart: number } };
    expect(body.weekStart).toBeNull();
    expect(body.resolvedLocale.weekStart).toBe(5);
  });

  it('timezone change rematerializes future routine occurrences', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const today = '2026-12-16';
    t.clock.set(Date.parse(`${today}T08:00:00Z`));
    // daily routine at 09:00 UTC
    const routineRes = await api(app, s.cookie, 'POST', '/api/v1/routines', {
      id: newId(),
      spaceId,
      title: 'Morning',
      mode: 'fixed',
      schedule: [
        {
          effectiveFrom: today,
          mode: 'fixed',
          rule: {
            preset: 'daily',
            freq: 'daily',
            interval: 1,
            slots: [{ start: '09:00', end: '10:00' }],
            startsOn: today,
            ends: { type: 'never' },
            exceptions: [],
          },
        },
      ],
    });
    expect(routineRes.status).toBe(200);

    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${today}&to=${today}`);
    const before = (cal.body as { tasks: { startAt: number }[] }).tasks[0];
    expect(before?.startAt).toBe(Date.parse(`${today}T09:00:00Z`));

    const patched = await api(app, s.cookie, 'PATCH', '/api/v1/settings', { timezone: 'Europe/Berlin' });
    expect(patched.status).toBe(200);

    const cal2 = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${today}&to=${today}`);
    const after = (cal2.body as { tasks: { startAt: number }[] }).tasks[0];
    expect(after?.startAt).toBe(Date.parse(`${today}T09:00:00+01:00`));
  });

  it('normalizes legacy nightRender hidden to collapsed on read', async () => {
    await fresh();
    const s = await setupInstance(app);
    const { settingsRepo } = await import('../../src/repos/settings.ts');
    const repo = settingsRepo({ db: t.deps.db, userId: s.adminId });
    await repo.update(await repo.get());
    await t.deps.db
      .updateTable('user_settings')
      .set({ data: JSON.stringify({ ...(await repo.get()), nightRender: 'hidden' }) })
      .where('user_id', '=', s.adminId)
      .execute();
    expect((await repo.get()).nightRender).toBe('collapsed');
    expect((await repo.getWithMeta())?.settings.nightRender).toBe('collapsed');
  });

  it('rotates the ICS-all token', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await api(app, s.cookie, 'POST', '/api/v1/settings/ics-all-token/rotate', {});
    expect(res.status).toBe(200);
    const token = (res.body as { icsToken: string }).icsToken;
    expect(token.length).toBeGreaterThan(20);
  });
});
