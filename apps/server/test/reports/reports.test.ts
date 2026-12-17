import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { createTestApp, setupInstance, jsonReq, cookieHeaders, type TestApp } from '../app.ts';
import { runSampleSeed } from '../../src/seed/index.ts';
import { WeeklyReportDataSchema, type WeeklyReportDTO } from '@prime/contracts';

let app: Hono;
let t: TestApp;
let mayaCookie: string;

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
  expect(login.status).toBe(200);
  mayaCookie = (login.headers.get('set-cookie') ?? '').match(/prime_session=([^;]+)/)?.[1] ?? '';
  expect(mayaCookie).toBeTruthy();
}

const auth = (): Record<string, string> => ({ ...cookieHeaders(mayaCookie), 'X-Prime-Client': 'web' });

afterEach(async () => {
  await t?.close();
});

describe('GET /reports', () => {
  it('lists stored weeks with badges and headline', async () => {
    await seed();
    const res = await jsonReq(app, '/api/v1/reports', {}, auth());
    expect(res.status).toBe(200);
    const rows = res.body as Array<Record<string, unknown>>;
    expect(rows.map((r) => r.weekStart)).toEqual([
      '2026-12-14',
      '2026-12-07',
      '2026-11-30',
      '2026-11-23',
      '2026-11-16',
    ]);
    const dec7 = rows.find((r) => r.weekStart === '2026-12-07') as Record<string, unknown>;
    expect(dec7.stale).toBe(true);
    expect(dec7.partial).toBe(false);
    expect(dec7.completionTime).toBe(0.78);
    const current = rows.find((r) => r.weekStart === '2026-12-14') as Record<string, unknown>;
    expect(current.partial).toBe(true);
    expect(current.stale).toBe(false);
  });
});

describe('GET /reports/:weekStart', () => {
  it('returns the stored report or 404', async () => {
    await seed();
    const res = await jsonReq(app, '/api/v1/reports/2026-12-07', {}, auth());
    expect(res.status).toBe(200);
    const body = res.body as WeeklyReportDTO;
    expect(body.weekStart).toBe('2026-12-07');
    expect(body.stale).toBe(true);

    const missing = await jsonReq(app, '/api/v1/reports/2026-05-04', {}, auth());
    expect(missing.status).toBe(404);
  });
});

describe('POST /reports/:weekStart/generate (counted set)', () => {
  it('generates the seeded Dec 7–13 week and matches a hand-check of the seeded rows', async () => {
    await seed();
    const res = await jsonReq(app, '/api/v1/reports/2026-12-07/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const report = res.body as WeeklyReportDTO;
    expect(report.stale).toBe(false);
    expect(report.partial).toBe(false);

    // The payload validates against the contracts schema.
    const data = WeeklyReportDataSchema.parse(report.data);

    // Hand-check of the seeded Dec 7–13 rows under the counted-set rules
    // (every task whose startAt falls in the week, minus not_needed skips):
    // done 14 = 6 standalone tasks + math Mon/Tue/Wed-22:00 + physics Dec 7 +
    //           3 morning runs (Mon/Wed/Fri) + weekly review (Sun);
    // skipped 1 = email professor; notNeeded 1 = cancel subscription;
    // missed 6 = call bank, submit scholarship, physics leftover,
    //            math Wed-16:00, physics Dec 9, physics Dec 11.
    expect(data.headline.counts).toEqual({ done: 14, skipped: 1, notNeeded: 1, missed: 6 });
    // Internal consistency: done + skipped + missed = counted (21) = total
    // planned minutes split across those statuses.
    expect(data.headline.counts.done + data.headline.counts.skipped + data.headline.counts.missed).toBe(21);
    expect(data.missedList).toHaveLength(6);
    expect(data.headline.plannedMin).toBe(1275);
    expect(data.headline.actualMin).toBe(895);
    expect(data.headline.completionTime).toBe(0.67);
    expect(data.headline.completionCount).toBe(0.67);

    // deltaPts = completionTime − the stored previous week's completionTime.
    const prev = await jsonReq(app, '/api/v1/reports/2026-11-30', {}, auth());
    expect((prev.body as WeeklyReportDTO).data.headline.completionTime).toBe(0.64);
    expect(data.headline.deltaPts).toBe(0.03);

    // Routine adherence/streaks derive from the seeded occurrence rows.
    const math = data.routines.find((r) => r.title === 'Math practice');
    expect(math?.adherence).toBe(0.75);
    expect(math?.currentStreak).toBe(1);
    expect(math?.bestStreak).toBe(8);
  });
});

describe('preflight + skip-remaining', () => {
  it('preflight lists current-week leftovers; skip-remaining clears them', async () => {
    await seed();
    const before = await jsonReq(app, '/api/v1/reports/2026-12-14/preflight', {}, auth());
    expect(before.status).toBe(200);
    const tasks = (before.body as { tasks: Array<{ title: string; status: string }> }).tasks;
    const titles = tasks.map((t) => t.title).sort();
    expect(titles).toContain('Revise thermodynamics formulas');
    expect(titles).toContain('Call bank about card');
    expect(titles).toContain('Submit scholarship form');
    expect(titles.filter((x) => x === 'Physics revision')).toHaveLength(2);

    const skip = await jsonReq(app, '/api/v1/reports/2026-12-14/skip-remaining', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({}),
    });
    expect(skip.status).toBe(200);
    expect((skip.body as { ok: boolean }).ok).toBe(true);

    const after = await jsonReq(app, '/api/v1/reports/2026-12-14/preflight', {}, auth());
    expect((after.body as { tasks: unknown[] }).tasks).toEqual([]);

    // Skipping changed the week → the stored partial report is now stale.
    const report = await jsonReq(app, '/api/v1/reports/2026-12-14', {}, auth());
    expect((report.body as WeeklyReportDTO).stale).toBe(true);
  });
});

describe('GET /reports/:weekStart/export', () => {
  it('md contains the headline; json returns the stored report row', async () => {
    await seed();
    const md = await jsonReq(app, '/api/v1/reports/2026-12-07/export?format=md', {}, auth());
    expect(md.status).toBe(200);
    expect(typeof md.body).toBe('string');
    expect((md.body as string).includes('# Weekly report')).toBe(true);
    expect((md.body as string).includes('Completion')).toBe(true);

    const json = await jsonReq(app, '/api/v1/reports/2026-12-07/export?format=json', {}, auth());
    expect(json.status).toBe(200);
    const body = json.body as WeeklyReportDTO;
    expect(body.weekStart).toBe('2026-12-07');
    expect(body.stale).toBe(true);
    // The snapshot data — not the account export — is what gets downloaded.
    expect(body.data.headline.counts.done).toBeGreaterThan(0);
    expect((body as unknown as { format?: string }).format).toBeUndefined();
  });
});
