import { afterEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../app.ts';
import { runSampleSeed } from '../../src/seed/index.ts';
import { systemRepos } from '../../src/repos/index.ts';
import { makeServiceCtx } from '../../src/services/context.ts';

let t: TestApp;

afterEach(async () => {
  await t?.close();
});

describe('prime dev seed --sample', () => {
  it('creates both users with the demo dataset', async () => {
    t = await createTestApp();
    await runSampleSeed(t.deps, { now: '2026-12-16T15:12:00+01:00' });

    const sys = systemRepos(t.deps.db);
    const maya = await sys.users.findByEmail('maya@example.com');
    const sam = await sys.users.findByEmail('sam@example.com');
    expect(maya).toBeTruthy();
    expect(sam?.role).toBe('admin');
    expect(maya?.status).toBe('active');

    const ctx = makeServiceCtx(t.deps, maya?.id ?? '');
    const [spaces, projects, tasks, events, routines, reports] = await Promise.all([
      ctx.repos.spaces.list(),
      ctx.repos.spaces.projects().list(),
      ctx.repos.tasks.list(),
      ctx.repos.events.list(),
      ctx.repos.routines.list(),
      ctx.repos.weeklyReports.list(),
    ]);
    expect(spaces.map((s) => s.name)).toEqual(['Competitive Exam', 'Fitness', 'Personal', 'Birthdays', 'Holidays']);
    expect(spaces.find((s) => s.name === 'Holidays')?.visible).toBe(false);
    expect(projects).toHaveLength(3);
    expect(routines).toHaveLength(4);
    expect(events).toHaveLength(5);
    expect(tasks.length).toBeGreaterThan(20);
    expect(reports.map((r) => r.weekStart).sort()).toEqual([
      '2026-11-16',
      '2026-11-23',
      '2026-11-30',
      '2026-12-07',
      '2026-12-14',
    ]);

    const settings = await ctx.repos.settings.get();
    expect(settings.timezone).toBe('Europe/Berlin');
    expect(settings.dayBoundaries.default).toEqual({ start: '07:00', end: '00:00' });
  });

  it('fails clearly when the sample users already exist (idempotent-ish)', async () => {
    t = await createTestApp();
    await runSampleSeed(t.deps, { now: '2026-12-16T15:12:00+01:00' });
    await expect(runSampleSeed(t.deps, { now: '2026-12-16T15:12:00+01:00' })).rejects.toThrow(
      /already present/,
    );
  });

  it('seeds routine occurrence rows directly (fixed + flexible leftovers)', async () => {
    t = await createTestApp();
    await runSampleSeed(t.deps, { now: '2026-12-16T15:12:00+01:00' });
    const maya = await systemRepos(t.deps.db).users.findByEmail('maya@example.com');
    const ctx = makeServiceCtx(t.deps, maya?.id ?? '');
    const routines = await ctx.repos.routines.list();
    const phys = routines.find((r) => r.title === 'Physics revision');
    const physOcc = (await ctx.repos.tasks.list()).filter((x) => x.routineId === phys?.id);
    expect(physOcc.some((x) => x.periodKey === 'W:2026-12-14' && x.startAt == null)).toBe(true);
    expect(physOcc.filter((x) => x.periodKey === 'W:2026-12-14' && x.startAt == null)).toHaveLength(2);

    const math = routines.find((r) => r.title === 'Math practice');
    const mathOcc = (await ctx.repos.tasks.list()).filter((x) => x.routineId === math?.id && x.startAt != null);
    expect(mathOcc.length).toBeGreaterThanOrEqual(10);
  });
});
