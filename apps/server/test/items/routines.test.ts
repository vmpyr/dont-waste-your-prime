import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { newId, type RecurrenceRule } from '@prime/contracts';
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

const TODAY = '2026-12-16';

function dailyRule(overrides: Partial<RecurrenceRule> = {}): RecurrenceRule {
  return {
    preset: 'daily',
    freq: 'daily',
    interval: 1,
    slots: [{ start: '09:00', end: '10:00' }],
    startsOn: TODAY,
    ends: { type: 'never' },
    exceptions: [],
    ...overrides,
  };
}

async function makeDailyRoutine(s: { cookie: string }, spaceId: string, overrides: Record<string, unknown> = {}) {
  const res = await api(app, s.cookie, 'POST', '/api/v1/routines', {
    id: newId(),
    spaceId,
    title: 'Morning routine',
    mode: 'fixed',
    schedule: [{ effectiveFrom: TODAY, mode: 'fixed', rule: dailyRule() }],
    ...overrides,
  });
  expect(res.status).toBe(200);
  return res.body as { id: string };
}

describe('routines', () => {
  it('materializes fixed occurrences on create', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    const routine = await makeDailyRoutine(s, spaceId);
    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    const tasks = (cal.body as { tasks: Array<{ routineId: string | null; startAt: number; endAt: number }> }).tasks.filter(
      (x) => x.routineId === routine.id,
    );
    expect(tasks.length).toBe(1);
    expect(tasks[0]?.startAt).toBe(Date.parse(`${TODAY}T09:00:00Z`));
    expect(tasks[0]?.endAt).toBe(Date.parse(`${TODAY}T10:00:00Z`));
  });

  it('materialization is idempotent (no duplicate rows on calendar refetch)', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    const routine = await makeDailyRoutine(s, spaceId);
    await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    const count = (cal.body as { tasks: Array<{ routineId: string | null }> }).tasks.filter((x) => x.routineId === routine.id).length;
    expect(count).toBe(1);
  });

  it('edit scope this detaches the occurrence without touching other days', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    const routine = await makeDailyRoutine(s, spaceId);

    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    const occ = (cal.body as { tasks: Array<{ id: string; startAt: number; routineId: string | null }> }).tasks.find(
      (x) => x.routineId === routine.id,
    );
    expect(occ).toBeTruthy();

    const moved = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${occ?.id}?scope=this`, {
      startAt: Date.parse(`${TODAY}T14:00:00Z`),
      endAt: Date.parse(`${TODAY}T15:00:00Z`),
    });
    expect(moved.status).toBe(200);
    expect((moved.body as { detached: boolean }).detached).toBe(true);

    // tomorrow's occurrence is untouched
    const next = '2026-12-17';
    const tom = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${next}&to=${next}`);
    const tomTask = (tom.body as { tasks: Array<{ startAt: number }> }).tasks.find((x) => x.startAt === Date.parse(`${next}T09:00:00Z`));
    expect(tomTask).toBeTruthy();
  });

  it('edit scope following re-times this and future occurrences', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    const routine = await makeDailyRoutine(s, spaceId);

    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    const occ = (cal.body as { tasks: Array<{ id: string; routineId: string | null }> }).tasks.find((x) => x.routineId === routine.id);
    const res = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${occ?.id}?scope=following`, {
      startAt: Date.parse(`${TODAY}T11:00:00Z`),
      endAt: Date.parse(`${TODAY}T12:00:00Z`),
    });
    expect(res.status).toBe(200);

    const cal2 = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    const today = (cal2.body as { tasks: Array<{ routineId: string | null; startAt: number }> }).tasks.filter(
      (x) => x.routineId === routine.id,
    );
    expect(today.length).toBe(1);
    expect(today[0]?.startAt).toBe(Date.parse(`${TODAY}T11:00:00Z`));

    const next = '2026-12-17';
    const tom = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${next}&to=${next}`);
    const tomTask = (tom.body as { tasks: Array<{ startAt: number }> }).tasks.find((x) => x.startAt === Date.parse(`${next}T11:00:00Z`));
    expect(tomTask).toBeTruthy();
  });

  it('past completed occurrences are untouched by routine schedule edits', async () => {
    await fresh();
    const s = await setupInstance(app);
    // Create the routine two days back so earlier occurrence rows exist.
    const start = '2026-12-14';
    t.clock.set(Date.parse(`${start}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    const res = await api(app, s.cookie, 'POST', '/api/v1/routines', {
      id: newId(),
      spaceId,
      title: 'Morning routine',
      mode: 'fixed',
      schedule: [{ effectiveFrom: start, mode: 'fixed', rule: dailyRule({ startsOn: start }) }],
    });
    const routine = res.body as { id: string };
    expect(res.status).toBe(200);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));

    // Complete yesterday's occurrence.
    const yest = '2026-12-15';
    const yestOcc = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${yest}&to=${yest}`);
    const yestTask = (yestOcc.body as { tasks: Array<{ id: string; routineId: string | null }> }).tasks.find(
      (x) => x.routineId === routine.id,
    );
    expect(yestTask).toBeTruthy();
    await api(app, s.cookie, 'POST', `/api/v1/tasks/${yestTask?.id}/complete`, {
      finishedAt: Date.parse(`${yest}T10:00:00Z`),
      startedAt: Date.parse(`${yest}T09:00:00Z`),
    });

    // re-time the routine from today — the past done row must keep 09:00 and its completion
    const patched = await api(app, s.cookie, 'PATCH', `/api/v1/routines/${routine.id}`, {
      schedule: [{ effectiveFrom: TODAY, mode: 'fixed', rule: dailyRule({ slots: [{ start: '16:00', end: '17:00' }] }) }],
    });
    expect(patched.status).toBe(200);

    const past = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${yest}&to=${yest}`);
    const pastTask = (past.body as { tasks: Array<{ id: string; status: string; startAt: number }> }).tasks.find((x) => x.id === yestTask?.id);
    expect(pastTask?.status).toBe('done');
    expect(pastTask?.startAt).toBe(Date.parse(`${yest}T09:00:00Z`));

    const today2 = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    const todayTask = (today2.body as { tasks: Array<{ startAt: number }> }).tasks.find((x) => x.startAt === Date.parse(`${TODAY}T16:00:00Z`));
    expect(todayTask).toBeTruthy();
  });

  it('scope all applies the change to every future occurrence', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    const routine = await makeDailyRoutine(s, spaceId);
    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    const occ = (cal.body as { tasks: Array<{ id: string; routineId: string | null }> }).tasks.find((x) => x.routineId === routine.id);
    const res = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${occ?.id}?scope=all`, {
      startAt: Date.parse(`${TODAY}T13:00:00Z`),
      endAt: Date.parse(`${TODAY}T14:00:00Z`),
    });
    expect(res.status).toBe(200);
    const next = '2026-12-17';
    const tom = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${next}&to=${next}`);
    const tomTask = (tom.body as { tasks: Array<{ startAt: number }> }).tasks.find((x) => x.startAt === Date.parse(`${next}T13:00:00Z`));
    expect(tomTask).toBeTruthy();
  });

  it('applies a drag-move to following occurrences', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    const routine = await makeDailyRoutine(s, spaceId);
    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    const occ = (cal.body as { tasks: Array<{ id: string; routineId: string | null }> }).tasks.find((x) => x.routineId === routine.id);
    // simulate the drag: this-scope move first
    await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${occ?.id}?scope=this`, {
      startAt: Date.parse(`${TODAY}T10:30:00Z`),
      endAt: Date.parse(`${TODAY}T11:30:00Z`),
    });
    const moved = await api(app, s.cookie, 'POST', `/api/v1/tasks/${occ?.id}/apply-move?scope=following`, {});
    expect(moved.status).toBe(200);
    const next = '2026-12-17';
    const tom = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${next}&to=${next}`);
    const tomTask = (tom.body as { tasks: Array<{ startAt: number }> }).tasks.find((x) => x.startAt === Date.parse(`${next}T10:30:00Z`));
    expect(tomTask).toBeTruthy();
  });

  it('archive/unarchive stops and resumes materialization; delete purges occurrences', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    const routine = await makeDailyRoutine(s, spaceId);

    const archived = await api(app, s.cookie, 'POST', `/api/v1/routines/${routine.id}/archive`, {});
    expect((archived.body as { archivedAt: number | null }).archivedAt).not.toBeNull();

    const unarchived = await api(app, s.cookie, 'POST', `/api/v1/routines/${routine.id}/unarchive`, {});
    expect((unarchived.body as { archivedAt: number | null }).archivedAt).toBeNull();

    const del = await api(app, s.cookie, 'DELETE', `/api/v1/routines/${routine.id}`);
    expect(del.status).toBe(200);
    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    expect((cal.body as { tasks: Array<{ routineId: string | null }> }).tasks.filter((x) => x.routineId === routine.id).length).toBe(0);
    const get = await api(app, s.cookie, 'GET', `/api/v1/routines/${routine.id}`);
    expect(get.status).toBe(404);
  });

  it('preview returns next occurrences and mini-month dates', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const res = await api(app, s.cookie, 'POST', '/api/v1/routines/preview', {
      mode: 'fixed',
      rule: dailyRule(),
    });
    expect(res.status).toBe(200);
    const body = res.body as { occurrences: Array<{ date: string; start: string; end: string }>; monthDates: string[] };
    expect(body.occurrences.length).toBe(10);
    expect(body.occurrences[0]).toEqual({ date: TODAY, start: '09:00', end: '10:00' });
    expect(body.monthDates.length).toBe(42);
  });

  it('stats report adherence and streaks', async () => {
    await fresh();
    const s = await setupInstance(app);
    const start = '2026-12-14';
    t.clock.set(Date.parse(`${start}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    const res = await api(app, s.cookie, 'POST', '/api/v1/routines', {
      id: newId(),
      spaceId,
      title: 'Morning routine',
      mode: 'fixed',
      schedule: [{ effectiveFrom: start, mode: 'fixed', rule: dailyRule({ startsOn: start }) }],
    });
    const routine = res.body as { id: string };
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    // Complete two counted occurrences (today's hasn't started yet at 08:00)
    for (const day of ['2026-12-14', '2026-12-15']) {
      const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${day}&to=${day}`);
      const task = (cal.body as { tasks: Array<{ id: string; routineId: string | null }> }).tasks.find((x) => x.routineId === routine.id);
      await api(app, s.cookie, 'POST', `/api/v1/tasks/${task?.id}/complete`, {
        finishedAt: Date.parse(`${day}T10:00:00Z`),
        startedAt: Date.parse(`${day}T09:00:00Z`),
      });
    }
    const detail = await api(app, s.cookie, 'GET', `/api/v1/routines/${routine.id}`);
    const stats = (detail.body as { stats: { adherence: { week: number | null }; currentStreak: number; bestStreak: number; series12w: Array<number | null> } }).stats;
    expect(stats.adherence.week).toBe(1);
    expect(stats.currentStreak).toBe(2);
    expect(stats.bestStreak).toBe(2);
    expect(stats.series12w.length).toBe(12);
  });

  it('flexible routines materialize unscheduled occurrences', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    const res = await api(app, s.cookie, 'POST', '/api/v1/routines', {
      id: newId(),
      spaceId,
      title: 'Flex',
      mode: 'flexible',
      schedule: [
        {
          effectiveFrom: TODAY,
          mode: 'flexible',
          rule: {
            count: 2,
            period: 'day',
            durationMin: 30,
            windows: [{ weekdays: [1, 2, 3, 4, 5, 6, 7], start: '09:00', end: '18:00' }],
            minGapDays: 0,
            startsOn: TODAY,
            ends: { type: 'never' },
          },
        },
      ],
    });
    expect(res.status).toBe(200);
    const unsched = await api(app, s.cookie, 'GET', '/api/v1/tasks?view=unscheduled');
    const flex = (unsched.body as Array<{ title: string; periodKey: string | null }>).filter((x) => x.title === 'Flex');
    expect(flex.length).toBe(2);
    expect(flex[0]?.periodKey).toBe(`D:${TODAY}`);
  });

  it('isolation: user B gets 404 on user A routines', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const routine = await makeDailyRoutine(s, spaceId);
    const { registerUser } = await import('./helpers.ts');
    const b = await registerUser(t);
    expect((await api(app, b.cookie, 'GET', `/api/v1/routines/${routine.id}`)).status).toBe(404);
  });

  it('create accepts projectId null (no project chosen)', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    const res = await api(app, s.cookie, 'POST', '/api/v1/routines', {
      id: newId(),
      spaceId,
      projectId: null,
      title: 'No project',
      mode: 'fixed',
      schedule: [{ effectiveFrom: TODAY, mode: 'fixed', rule: dailyRule() }],
    });
    expect(res.status).toBe(200);
    expect((res.body as { projectId: string | null }).projectId).toBeNull();
  });

  it('does not materialize an already-elapsed slot for today at creation', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T15:12:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    const res = await api(app, s.cookie, 'POST', '/api/v1/routines', {
      id: newId(),
      spaceId,
      title: 'Late-added morning',
      mode: 'fixed',
      schedule: [{ effectiveFrom: TODAY, mode: 'fixed', rule: dailyRule({ slots: [{ start: '07:00', end: '07:30' }] }) }],
    });
    const routine = res.body as { id: string };
    const rows = await t.db.db
      .selectFrom('tasks')
      .selectAll()
      .where('routine_id', '=', routine.id)
      .execute();
    const starts = rows.map((r) => r.start_at).sort();
    // today's 07:00 slot is already over at 15:12 — it must not exist.
    expect(starts).not.toContain(Date.parse(`${TODAY}T07:00:00Z`));
    // the same rule still materializes the next occurrence
    expect(starts).toContain(Date.parse('2026-12-17T07:00:00Z'));
    expect(rows.length).toBeGreaterThan(1);
  });

  it('archive removes future untouched occurrences', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    const res = await api(app, s.cookie, 'POST', '/api/v1/routines', {
      id: newId(),
      spaceId,
      title: 'QAR4 every3',
      mode: 'fixed',
      schedule: [
        {
          effectiveFrom: TODAY,
          mode: 'fixed',
          rule: { preset: 'every_n_days', freq: 'daily', interval: 3, slots: [{ start: '09:00', end: '10:00' }], startsOn: TODAY, ends: { type: 'never' }, exceptions: [] },
        },
      ],
    });
    const routine = res.body as { id: string };
    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=2027-01-10`);
    expect((cal.body as { tasks: Array<{ routineId: string | null }> }).tasks.filter((x) => x.routineId === routine.id).length).toBeGreaterThan(3);
    await api(app, s.cookie, 'POST', `/api/v1/routines/${routine.id}/archive`, {});
    const cal2 = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=2027-01-10`);
    expect((cal2.body as { tasks: Array<{ routineId: string | null }> }).tasks.filter((x) => x.routineId === routine.id).length).toBe(0);
  });

  it('clamps a future effectiveFrom to the server today (client tz drift)', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T15:12:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    // The client's browser-timezone "today" can be the day after the server's.
    const res = await api(app, s.cookie, 'POST', '/api/v1/routines', {
      id: newId(),
      spaceId,
      title: 'Flex week',
      mode: 'flexible',
      schedule: [
        {
          effectiveFrom: '2026-12-17',
          mode: 'flexible',
          rule: {
            count: 2,
            period: 'week',
            durationMin: 30,
            windows: [{ weekdays: [1, 2, 3, 4, 5], start: '09:00', end: '12:00' }],
            minGapDays: 0,
            startsOn: '2026-12-16',
            ends: { type: 'never' },
          },
        },
      ],
    });
    expect(res.status).toBe(200);
    const seg = (res.body as { schedule: Array<{ effectiveFrom: string }> }).schedule[0];
    expect(seg?.effectiveFrom).toBe(TODAY);
    const unsched = await api(app, s.cookie, 'GET', '/api/v1/tasks?view=unscheduled');
    const flex = (unsched.body as Array<{ title: string; periodKey: string | null }>).filter((x) => x.title === 'Flex week');
    expect(flex.length).toBe(2);
  });

  it('createRoutine honors a client-provided id', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    const clientId = newId();
    const res = await api(app, s.cookie, 'POST', '/api/v1/routines', {
      id: clientId,
      spaceId,
      title: 'Client id routine',
      mode: 'fixed',
      schedule: [{ effectiveFrom: TODAY, mode: 'fixed', rule: dailyRule() }],
    });
    expect(res.status).toBe(200);
    expect((res.body as { id: string }).id).toBe(clientId);
  });

  it('POST /routines/:id/restore revives a deleted routine and rematerializes occurrences', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    const routine = await makeDailyRoutine(s, spaceId);
    // a live routine cannot be restored
    expect((await api(app, s.cookie, 'POST', `/api/v1/routines/${routine.id}/restore`, {})).status).toBe(404);

    await api(app, s.cookie, 'DELETE', `/api/v1/routines/${routine.id}`);
    const before = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    expect((before.body as { tasks: Array<{ routineId: string | null }> }).tasks.filter((x) => x.routineId === routine.id).length).toBe(0);

    const restored = await api(app, s.cookie, 'POST', `/api/v1/routines/${routine.id}/restore`, {});
    expect(restored.status).toBe(200);
    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    const tasks = (cal.body as { tasks: Array<{ routineId: string | null; startAt: number }> }).tasks.filter(
      (x) => x.routineId === routine.id,
    );
    expect(tasks.length).toBe(1);
    expect(tasks[0]?.startAt).toBe(Date.parse(`${TODAY}T09:00:00Z`));
  });

  it('patching routine spaceId propagates to future occurrences', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    const other = await createSpace(app, s.cookie, { name: 'Other space' });
    const routine = await makeDailyRoutine(s, spaceId);
    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    const occ = (cal.body as { tasks: Array<{ id: string; spaceId: string; routineId: string | null }> }).tasks.find(
      (x) => x.routineId === routine.id,
    );
    expect(occ?.spaceId).toBe(spaceId);

    const patched = await api(app, s.cookie, 'PATCH', `/api/v1/routines/${routine.id}`, { spaceId: other });
    expect(patched.status).toBe(200);
    expect((patched.body as { spaceId: string }).spaceId).toBe(other);

    const cal2 = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    const occ2 = (cal2.body as { tasks: Array<{ spaceId: string; routineId: string | null }> }).tasks.find(
      (x) => x.routineId === routine.id,
    );
    expect(occ2?.spaceId).toBe(other);
  });
});
