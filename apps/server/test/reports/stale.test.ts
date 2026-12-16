import { afterEach, describe, expect, it } from 'vitest';
import type { WeeklyReportData } from '@prime/contracts';
import { createTestApp, setupInstance, type TestApp } from '../app.ts';
import { runSampleSeed } from '../../src/seed/index.ts';
import { markReportsStale } from '../../src/services/reports/stale.ts';
import { wireReports, type ItemHookRegistry } from '../../src/services/reports/wire.ts';
import { makeServiceCtx } from '../../src/services/context.ts';
import { repos, systemRepos } from '../../src/repos/index.ts';

type ItemHook = Parameters<ItemHookRegistry['registerItemHook']>[0];

let t: TestApp;

afterEach(async () => {
  await t?.close();
});

describe('markReportsStale', () => {
  it('marks overlapping reports stale, leaves non-overlapping alone', async () => {
    t = await createTestApp();
    await setupInstance(t.app);
    await runSampleSeed(t.deps, { now: '2026-12-16T15:12:00+01:00' });

    const maya = await systemRepos(t.deps.db).users.findByEmail('maya@example.com');
    expect(maya).toBeTruthy();
    const ctx = makeServiceCtx(t.deps, maya?.id ?? '');

    // Regenerate both weeks so they start clean (stale=false).
    const cur = await ctx.repos.weeklyReports.findByWeek('2026-12-14');
    const past = await ctx.repos.weeklyReports.findByWeek('2026-12-07');
    expect(cur && past).toBeTruthy();
    await ctx.repos.weeklyReports.upsert({
      weekStart: '2026-12-14',
      fromAt: Date.parse('2026-12-14T06:00:00Z'),
      toAt: Date.parse('2026-12-21T06:00:00Z'),
      partial: true,
      generatedAt: Date.parse('2026-12-16T14:12:00Z'),
      stale: false,
      data: cur?.data as WeeklyReportData,
    });
    await ctx.repos.weeklyReports.upsert({
      weekStart: '2026-12-07',
      fromAt: Date.parse('2026-12-07T06:00:00Z'),
      toAt: Date.parse('2026-12-14T06:00:00Z'),
      partial: false,
      generatedAt: Date.parse('2026-12-16T14:12:00Z'),
      stale: false,
      data: past?.data as WeeklyReportData,
    });

    // A change on Wed Dec 16 (current week) must not touch the Dec 7–13 row.
    await markReportsStale(ctx, [{ from: Date.parse('2026-12-16T12:00:00Z'), to: Date.parse('2026-12-16T13:00:00Z') }]);
    expect((await ctx.repos.weeklyReports.findByWeek('2026-12-14'))?.stale).toBe(true);
    expect((await ctx.repos.weeklyReports.findByWeek('2026-12-07'))?.stale).toBe(false);

    // A change inside Dec 7–13 marks that week stale.
    await markReportsStale(ctx, [{ from: Date.parse('2026-12-09T08:00:00Z'), to: Date.parse('2026-12-09T09:00:00Z') }]);
    expect((await ctx.repos.weeklyReports.findByWeek('2026-12-07'))?.stale).toBe(true);
  });

  it('is a no-op without intervals', async () => {
    t = await createTestApp();
    await setupInstance(t.app);
    await runSampleSeed(t.deps, { now: '2026-12-16T15:12:00+01:00' });
    const maya = await systemRepos(t.deps.db).users.findByEmail('maya@example.com');
    const ctx = makeServiceCtx(t.deps, maya?.id ?? '');
    await expect(markReportsStale(ctx, [])).resolves.toBeUndefined();
  });
});

describe('wireReports', () => {
  it('subscribes the hook so item changes mark reports stale', async () => {
    t = await createTestApp();
    await setupInstance(t.app);
    await runSampleSeed(t.deps, { now: '2026-12-16T15:12:00+01:00' });
    const maya = await systemRepos(t.deps.db).users.findByEmail('maya@example.com');
    expect(maya).toBeTruthy();
    const userId = maya?.id ?? '';
    const ctx = makeServiceCtx(t.deps, userId);

    // Fresh report so staleness is observable.
    const existing = await ctx.repos.weeklyReports.findByWeek('2026-12-14');
    await repos({ db: t.deps.db, userId }).weeklyReports.upsert({
      weekStart: '2026-12-14',
      fromAt: Date.parse('2026-12-14T06:00:00Z'),
      toAt: Date.parse('2026-12-21T06:00:00Z'),
      partial: true,
      generatedAt: Date.parse('2026-12-16T14:12:00Z'),
      stale: false,
      data: existing?.data as WeeklyReportData,
    });

    const capture: { hook: ItemHook | null } = { hook: null };
    wireReports({
      registerItemHook(hook) {
        capture.hook = hook;
      },
    });
    expect(capture.hook).toBeTruthy();
    const hook = capture.hook as ItemHook;

    await hook(ctx, {
      ref: { kind: 'task', id: 'x' },
      oldIntervals: [],
      newIntervals: [{ from: Date.parse('2026-12-16T12:00:00Z'), to: Date.parse('2026-12-16T13:00:00Z') }],
    });

    const report = await ctx.repos.weeklyReports.findByWeek('2026-12-14');
    expect(report?.stale).toBe(true);
  });
});
