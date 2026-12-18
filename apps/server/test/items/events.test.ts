import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { newId, type RecurrenceRule } from '@prime/contracts';
import { createTestApp, setupInstance, type TestApp } from '../app.ts';
import { api, createEvent, createSpace, registerUser } from './helpers.ts';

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

function weeklyRule(overrides: Partial<RecurrenceRule> = {}): RecurrenceRule {
  return {
    preset: 'weekly',
    freq: 'weekly',
    interval: 1,
    rows: [{ weekdays: [1, 2, 3, 4, 5], slots: [] }],
    startsOn: TODAY,
    ends: { type: 'never' },
    exceptions: [],
    ...overrides,
  };
}

describe('events', () => {
  it('creates, lists and reads timed events', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const ev = await createEvent(app, s.cookie, spaceId);
    expect(ev.body.title).toBe('Test event');
    const list = await api(app, s.cookie, 'GET', '/api/v1/events');
    expect((list.body as unknown[]).length).toBe(1);
    const get = await api(app, s.cookie, 'GET', `/api/v1/events/${ev.id}`);
    expect((get.body as { id: string }).id).toBe(ev.id);
  });

  it('creates all-day and floating events', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const allDay = await createEvent(app, s.cookie, spaceId, {
      allDay: true,
      startDate: '2026-12-24',
      endDate: '2026-12-26',
      startAt: null,
      endAt: null,
    });
    expect((allDay.body as { allDay: boolean; startDate: string | null }).allDay).toBe(true);
    const floating = await createEvent(app, s.cookie, spaceId, {
      floating: true,
      startLocal: '2026-12-16T18:00',
      endLocal: '2026-12-16T19:30',
      startAt: null,
      endAt: null,
    });
    const fb = floating.body as { floating: boolean; startLocal: string };
    expect(fb.floating).toBe(true);
    expect(fb.startLocal).toBe('2026-12-16T18:00');
  });

  it('resolves floating events in the viewer TZ and expands recurrence', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    await createEvent(app, s.cookie, spaceId, {
      floating: true,
      startLocal: '2026-12-16T18:00',
      endLocal: '2026-12-16T19:00',
      startAt: null,
      endAt: null,
    });
    await createEvent(app, s.cookie, spaceId, {
      title: 'Weekly',
      recurrence: weeklyRule(),
      tz: 'UTC',
      startAt: Date.parse(`${TODAY}T10:00:00Z`),
      endAt: Date.parse(`${TODAY}T11:00:00Z`),
    });

    // viewer in Berlin: floating 18:00 resolves to 17:00 UTC
    await api(app, s.cookie, 'PATCH', '/api/v1/settings', { timezone: 'Europe/Berlin' });
    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=2026-12-18`);
    const body = cal.body as {
      eventInstances: Array<{ title: string; startAt: number; key: string }>;
    };
    const floating = body.eventInstances.find((x) => x.title === 'Test event');
    expect(floating?.startAt).toBe(Date.parse(`${TODAY}T17:00:00Z`));
    const weekly = body.eventInstances.filter((x) => x.title === 'Weekly');
    // Mon-Fri recurrence from Wed → Wed, Thu, Fri
    expect(weekly.length).toBe(3);
    expect(weekly[0]?.key).toBe(`${weekly[0]?.key.split('@')[0]}@${TODAY}`);
  });

  it('patches a single occurrence via an override', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const ev = await createEvent(app, s.cookie, spaceId, {
      title: 'Standup',
      recurrence: weeklyRule(),
      tz: 'UTC',
      startAt: Date.parse(`${TODAY}T10:00:00Z`),
      endAt: Date.parse(`${TODAY}T11:00:00Z`),
    });
    const res = await api(app, s.cookie, 'PATCH', `/api/v1/events/${ev.id}?scope=this&occurrence=2026-12-17`, {
      title: 'Standup (moved)',
      startAt: Date.parse('2026-12-17T15:00:00Z'),
      endAt: Date.parse('2026-12-17T15:30:00Z'),
    });
    expect(res.status).toBe(200);
    const detail = await api(app, s.cookie, 'GET', `/api/v1/events/${ev.id}`);
    const overrides = (detail.body as { overrides: Array<{ occurrenceKey: string; patch: Record<string, unknown> }> }).overrides;
    expect(overrides.length).toBe(1);
    expect(overrides[0]?.occurrenceKey).toBe('2026-12-17');
    expect(overrides[0]?.patch.title).toBe('Standup (moved)');

    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=2026-12-16&to=2026-12-18`);
    const instances = (cal.body as { eventInstances: Array<{ title: string; startAt: number; key: string }> }).eventInstances;
    const moved = instances.find((x) => x.key.endsWith('@2026-12-17'));
    expect(moved?.title).toBe('Standup (moved)');
    expect(moved?.startAt).toBe(Date.parse('2026-12-17T15:00:00Z'));
    const wed = instances.find((x) => x.key.endsWith('@2026-12-16'));
    expect(wed?.title).toBe('Standup');
  });

  it('deletes a single occurrence with an override', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const ev = await createEvent(app, s.cookie, spaceId, {
      title: 'Standup',
      recurrence: weeklyRule(),
      tz: 'UTC',
      startAt: Date.parse(`${TODAY}T10:00:00Z`),
      endAt: Date.parse(`${TODAY}T11:00:00Z`),
    });
    const del = await api(app, s.cookie, 'DELETE', `/api/v1/events/${ev.id}?scope=this&occurrence=2026-12-17`);
    expect(del.status).toBe(200);
    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=2026-12-16&to=2026-12-18`);
    const keys = (cal.body as { eventInstances: Array<{ key: string }> }).eventInstances.map((x) => x.key);
    expect(keys.filter((k) => k.endsWith('@2026-12-17')).length).toBe(0);
    expect(keys.filter((k) => k.endsWith('@2026-12-16')).length).toBe(1);
  });

  it('restores a deleted series (undo) incl. split children', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const ev = await createEvent(app, s.cookie, spaceId, {
      title: 'Standup',
      recurrence: weeklyRule(),
      tz: 'UTC',
      startAt: Date.parse(`${TODAY}T10:00:00Z`),
      endAt: Date.parse(`${TODAY}T11:00:00Z`),
    });
    // Split once so the series has a child, then delete scope=all.
    await api(app, s.cookie, 'PATCH', `/api/v1/events/${ev.id}?scope=following&occurrence=2026-12-18`, { title: 'Standup v2' });
    const del = await api(app, s.cookie, 'DELETE', `/api/v1/events/${ev.id}?scope=all`);
    expect(del.status).toBe(200);
    const gone = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=2026-12-21`);
    expect((gone.body as { eventInstances: unknown[] }).eventInstances.length).toBe(0);
    expect((await api(app, s.cookie, 'GET', `/api/v1/events/${ev.id}`)).status).toBe(404);

    const restored = await api(app, s.cookie, 'POST', `/api/v1/events/${ev.id}/restore`, {});
    expect(restored.status).toBe(200);
    expect((restored.body as { id: string }).id).toBe(ev.id);
    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=2026-12-21`);
    const instances = (cal.body as { eventInstances: Array<{ title: string; key: string }> }).eventInstances;
    // Base series rows (child included) are back; the split child still applies from Dec 18.
    expect(instances.some((x) => x.title === 'Standup' && x.key.endsWith('@2026-12-16'))).toBe(true);
    expect(instances.some((x) => x.title === 'Standup v2' && x.key.endsWith('@2026-12-18'))).toBe(true);
  });

  it('restoreEvent 404s for a live (non-deleted) event', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const ev = await createEvent(app, s.cookie, spaceId);
    expect((await api(app, s.cookie, 'POST', `/api/v1/events/${ev.id}/restore`, {})).status).toBe(404);
  });

  it('splits a series with scope=following', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const ev = await createEvent(app, s.cookie, spaceId, {
      title: 'Standup',
      recurrence: weeklyRule(),
      tz: 'UTC',
      startAt: Date.parse(`${TODAY}T10:00:00Z`),
      endAt: Date.parse(`${TODAY}T11:00:00Z`),
    });
    const split = await api(app, s.cookie, 'PATCH', `/api/v1/events/${ev.id}?scope=following&occurrence=2026-12-18`, {
      title: 'Standup v2',
      startAt: Date.parse('2026-12-18T12:00:00Z'),
      endAt: Date.parse('2026-12-18T13:00:00Z'),
    });
    expect(split.status).toBe(200);
    const child = split.body as { id: string; seriesParentId: string | null; title: string };
    expect(child.seriesParentId).toBe(ev.id);
    expect(child.title).toBe('Standup v2');

    const original = await api(app, s.cookie, 'GET', `/api/v1/events/${ev.id}`);
    const ends = (original.body as { recurrence: { ends: { type: string; date?: string } } }).recurrence.ends;
    expect(ends.type).toBe('on');
    expect(ends.date).toBe('2026-12-17');

    // occurrences before the split keep the old title, from the split date use the child
    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=2026-12-16&to=2026-12-21`);
    const instances = (cal.body as { eventInstances: Array<{ title: string; key: string }> }).eventInstances;
    const dec16 = instances.find((x) => x.key.endsWith('@2026-12-16'));
    expect(dec16?.title).toBe('Standup');
    const dec18 = instances.find((x) => x.key.endsWith('@2026-12-18'));
    expect(dec18?.title).toBe('Standup v2');
    // next Monday (Dec 21) still comes from the split child
    const dec21 = instances.find((x) => x.key.endsWith('@2026-12-21'));
    expect(dec21?.title).toBe('Standup v2');
  });

  it('scope=all patches the base series and keeps overrides', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const ev = await createEvent(app, s.cookie, spaceId, {
      title: 'Standup',
      recurrence: weeklyRule(),
      tz: 'UTC',
      startAt: Date.parse(`${TODAY}T10:00:00Z`),
      endAt: Date.parse(`${TODAY}T11:00:00Z`),
    });
    await api(app, s.cookie, 'PATCH', `/api/v1/events/${ev.id}?scope=this&occurrence=2026-12-17`, { title: 'Override' });
    const all = await api(app, s.cookie, 'PATCH', `/api/v1/events/${ev.id}?scope=all`, { title: 'Standup renamed' });
    expect(all.status).toBe(200);
    const detail = await api(app, s.cookie, 'GET', `/api/v1/events/${ev.id}`);
    const body = detail.body as { title: string; overrides: unknown[] };
    expect(body.title).toBe('Standup renamed');
    expect(body.overrides.length).toBe(1);
  });

  it('renders the since-year label', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const ev = await createEvent(app, s.cookie, spaceId, {
      title: 'Alex',
      allDay: true,
      startDate: TODAY,
      endDate: TODAY,
      startAt: null,
      endAt: null,
      recurrence: {
        preset: 'yearly',
        freq: 'yearly',
        interval: 1,
        startsOn: TODAY,
        ends: { type: 'never' },
        exceptions: [],
        yearly: { month: 12, day: 16 },
      },
      sinceYear: 1990,
      sinceLabel: 'turns',
    });
    void ev;
    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    const inst = (cal.body as { eventInstances: Array<{ sinceLabel: string | null }> }).eventInstances[0];
    expect(inst?.sinceLabel).toBe('Alex turns 36');
  });

  it('restoreEvent returns the incremented version', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const ev = await createEvent(app, s.cookie, spaceId);
    const v0 = ev.body.version as number;
    await api(app, s.cookie, 'DELETE', `/api/v1/events/${ev.id}?scope=all`);
    const restored = await api(app, s.cookie, 'POST', `/api/v1/events/${ev.id}/restore`, {});
    expect(restored.status).toBe(200);
    const body = restored.body as { id: string; version: number };
    expect(body.id).toBe(ev.id);
    // delete + restore each bump the version; the restored row is re-fetched
    expect(body.version).toBe(v0 + 2);
  });

  it('rejects invalid time ranges on create', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const start = Date.parse('2026-12-16T10:00:00Z');
    // timed: endAt <= startAt
    const bad = await api(app, s.cookie, 'POST', '/api/v1/events', {
      id: newId(),
      spaceId,
      title: 'Bad timed',
      tz: 'UTC',
      startAt: start,
      endAt: start,
    });
    expect(bad.status).toBe(422);
    // all-day: endDate < startDate
    const allDay = await api(app, s.cookie, 'POST', '/api/v1/events', {
      id: newId(),
      spaceId,
      title: 'Bad all day',
      allDay: true,
      startDate: '2026-12-26',
      endDate: '2026-12-24',
    });
    expect(allDay.status).toBe(422);
    // floating: endLocal <= startLocal
    const floating = await api(app, s.cookie, 'POST', '/api/v1/events', {
      id: newId(),
      spaceId,
      title: 'Bad floating',
      floating: true,
      startLocal: '2026-12-16T18:00',
      endLocal: '2026-12-16T18:00',
    });
    expect(floating.status).toBe(422);
  });

  it('rejects invalid merged time ranges on patch', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const ev = await createEvent(app, s.cookie, spaceId);
    const start = Date.parse('2026-12-16T10:00:00Z');
    const bad = await api(app, s.cookie, 'PATCH', `/api/v1/events/${ev.id}`, {
      startAt: start,
      endAt: start - 60_000,
    });
    expect(bad.status).toBe(422);
  });

  it('isolation: user B gets 404 on user A events', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const ev = await createEvent(app, s.cookie, spaceId);
    const b = await registerUser(t);
    expect((await api(app, b.cookie, 'GET', `/api/v1/events/${ev.id}`)).status).toBe(404);
    expect((await api(app, b.cookie, 'PATCH', `/api/v1/events/${ev.id}`, { title: 'x' })).status).toBe(404);
  });
});
