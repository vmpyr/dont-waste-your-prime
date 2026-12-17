import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { newId } from '@prime/contracts';
import { createTestApp, setupInstance, type TestApp } from '../app.ts';
import { api, createEvent, createSpace, createTask } from './helpers.ts';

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

describe('calendar', () => {
  it('returns tasks by start range and unscheduled deadlines', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const inRange = await createTask(app, s.cookie, spaceId, {
      startAt: Date.parse(`${TODAY}T09:00:00Z`),
      endAt: Date.parse(`${TODAY}T10:00:00Z`),
    });
    const outside = await createTask(app, s.cookie, spaceId, {
      startAt: Date.parse('2026-12-20T09:00:00Z'),
      endAt: Date.parse('2026-12-20T10:00:00Z'),
    });
    const deadline = await createTask(app, s.cookie, spaceId, { deadlineAt: Date.parse(`${TODAY}T23:59:00Z`) });
    void outside;

    const res = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    expect(res.status).toBe(200);
    const tasks = (res.body as { tasks: Array<{ id: string }> }).tasks.map((x) => x.id);
    expect(tasks).toContain(inRange.id);
    expect(tasks).toContain(deadline.id);
    expect(tasks.length).toBe(2);
  });

  it('validates the range cap at 62 days', async () => {
    await fresh();
    const s = await setupInstance(app);
    const bad = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=2027-02-20`);
    expect(bad.status).toBe(422);
  });

  it('includes block instances and time entries in range', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId);
    await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/time-entries`, {
      startAt: Date.parse(`${TODAY}T09:00:00Z`),
      endAt: Date.parse(`${TODAY}T09:30:00Z`),
    });
    await api(app, s.cookie, 'POST', '/api/v1/blocks', {
      id: newId(),
      name: 'Lunch',
      kind: 'explicit',
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      start: '12:00',
      end: '13:00',
    });
    const res = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    const body = res.body as { timeEntries: unknown[]; blocks: Array<{ name: string; startAt: number }> };
    expect(body.timeEntries.length).toBe(1);
    const lunch = body.blocks.find((b) => b.name === 'Lunch');
    expect(lunch?.startAt).toBe(Date.parse(`${TODAY}T12:00:00Z`));
  });

  it('upcoming returns days grouped with tasks and events', async () => {
    await fresh();
    t.clock.set(Date.parse(`${TODAY}T12:00:00Z`));
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    await createTask(app, s.cookie, spaceId, {
      startAt: Date.parse(`${TODAY}T09:00:00Z`),
      endAt: Date.parse(`${TODAY}T10:00:00Z`),
    });
    await createEvent(app, s.cookie, spaceId, {
      allDay: true,
      startDate: TODAY,
      endDate: TODAY,
      startAt: null,
      endAt: null,
    });
    const res = await api(app, s.cookie, 'GET', '/api/v1/upcoming?days=3');
    expect(res.status).toBe(200);
    const days = (res.body as { days: Array<{ date: string; tasks: unknown[]; events: unknown[]; reminders: unknown[] }> }).days;
    expect(days.length).toBe(3);
    expect(days[0]?.date).toBe(TODAY);
    expect(days[0]?.tasks.length).toBe(1);
    expect(days[0]?.events.length).toBe(1);
  });
});

describe('search', () => {
  it('finds tasks, events and routines by title, capped at 20', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    await createTask(app, s.cookie, spaceId, { title: 'Study algebra' });
    await createEvent(app, s.cookie, spaceId, { title: 'Algebra class' });
    // single occurrence so the materialized rows don't crowd the search cap
    await api(app, s.cookie, 'POST', '/api/v1/routines', {
      id: newId(),
      spaceId,
      title: 'Algebra practice',
      mode: 'fixed',
      schedule: [
        {
          effectiveFrom: TODAY,
          mode: 'fixed',
          rule: {
            preset: 'daily',
            freq: 'daily',
            interval: 1,
            slots: [{ start: '09:00', end: '10:00' }],
            startsOn: TODAY,
            ends: { type: 'after', count: 1 },
            exceptions: [],
          },
        },
      ],
    });
    const res = await api(app, s.cookie, 'GET', '/api/v1/search?q=algebra');
    expect(res.status).toBe(200);
    const body = res.body as { tasks: Array<{ title: string }>; events: Array<{ title: string }>; routines: Array<{ title: string }> };
    expect(body.tasks.map((x) => x.title)).toContain('Study algebra');
    expect(body.events.map((x) => x.title)).toContain('Algebra class');
    expect(body.routines.map((x) => x.title)).toContain('Algebra practice');
  });

  it('is case-insensitive', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    await createTask(app, s.cookie, spaceId, { title: 'Buy MILK' });
    const res = await api(app, s.cookie, 'GET', '/api/v1/search?q=milk');
    expect((res.body as { tasks: Array<{ title: string }> }).tasks.length).toBe(1);
  });

  it('treats % and _ in the query literally (LIKE wildcards escaped)', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    await createTask(app, s.cookie, spaceId, { title: 'Task 100% done' });
    await createTask(app, s.cookie, spaceId, { title: 'Task 100X done' });
    await createTask(app, s.cookie, spaceId, { title: 'Task a_b done' });
    const res = await api(app, s.cookie, 'GET', `/api/v1/search?q=${encodeURIComponent('100%')}`);
    expect(res.status).toBe(200);
    const tasks = (res.body as { tasks: Array<{ title: string }> }).tasks.map((t) => t.title);
    expect(tasks).toContain('Task 100% done');
    expect(tasks).not.toContain('Task 100X done');
    const res2 = await api(app, s.cookie, 'GET', `/api/v1/search?q=${encodeURIComponent('a_b')}`);
    const tasks2 = (res2.body as { tasks: Array<{ title: string }> }).tasks.map((t) => t.title);
    expect(tasks2).toContain('Task a_b done');
    expect(tasks2).not.toContain('Task 100% done');
  });
});
