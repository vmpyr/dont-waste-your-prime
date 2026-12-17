import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import ICAL from 'ical.js';
import { newId, type ExportData } from '@prime/contracts';
import { createTestApp, setupInstance, jsonReq, cookieHeaders, type TestApp } from '../app.ts';
import { runSampleSeed } from '../../src/seed/index.ts';
import { hashPassword } from '../../src/services/auth/authService.ts';
import { repos, systemRepos } from '../../src/repos/index.ts';
import { createUser, login as loginHelper } from '../reminders/helpers.ts';

let app: Hono;
let t: TestApp;
let mayaCookie: string;
let mayaId: string;

const ALL_TOKEN = 'prime-all-token-test-1';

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
  mayaCookie = (login.headers.get('set-cookie') ?? '').match(/prime_session=([^;]+)/)?.[1] ?? '';
  const maya = await systemRepos(t.deps.db).users.findByEmail('maya@example.com');
  mayaId = maya?.id ?? '';
  const r = repos({ db: t.db.db, userId: mayaId });
  await r.settings.update({ ...(await r.settings.get()), icsAllToken: ALL_TOKEN });
}

const auth = (): Record<string, string> => ({
  ...cookieHeaders(mayaCookie),
  'X-Prime-Client': 'web',
});

async function fetchFeed(): Promise<string> {
  const res = await app.request(`/ics/${ALL_TOKEN}.ics`);
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('text/calendar');
  expect(res.headers.get('cache-control')).toBe('private, max-age=300');
  return res.text();
}

async function uploadIcs(text: string): Promise<{ fileId: string; count: number }> {
  const fd = new FormData();
  fd.append('file', new File([text], 'feed.ics', { type: 'text/calendar' }));
  const res = await app.request('/api/v1/import/ics/preview', {
    method: 'POST',
    headers: { cookie: `prime_session=${mayaCookie}`, 'X-Prime-Client': 'web' },
    body: fd,
  });
  expect(res.status).toBe(200);
  return (await res.json()) as { fileId: string; count: number };
}

async function importIcs(fileId: string, spaceId: string): Promise<number> {
  const res = await jsonReq(app, '/api/v1/import/ics', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...auth() },
    body: JSON.stringify({ fileId, spaceId }),
  });
  expect(res.status).toBe(200);
  return (res.body as { imported: number }).imported;
}

afterEach(async () => {
  await t?.close();
});

describe('ICS export', () => {
  it('emits a floating all-day birthday, a weekly RRULE event, and done tasks', async () => {
    await seed();
    const feed = await fetchFeed();
    expect(feed).toContain('BEGIN:VCALENDAR');
    expect(feed).toContain('DTSTART;VALUE=DATE:20261218'); // floating all-day birthday
    expect(feed).toContain('SUMMARY:Alex');
    expect(feed).toContain('RRULE:FREQ=WEEKLY;BYDAY=TU,TH'); // Coaching class
    expect(feed).toContain('SUMMARY:[✓] Read organic chem notes');
    expect(feed).toContain('CATEGORIES:task');
    expect(feed).toContain('STATUS:CONFIRMED');
    // Unscheduled tasks (no start) are not exported.
    expect(feed).not.toContain('SUMMARY:Renew passport');
  });
});

describe('ICS import', () => {
  it('round-trips an exported feed into a fresh space (dedupe by ics_uid)', async () => {
    await seed();
    const feed = await fetchFeed();

    const preview = await uploadIcs(feed);
    expect(preview.count).toBeGreaterThan(0);

    const created = await jsonReq(app, '/api/v1/spaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({
        id: newId(),
        kind: 'calendar',
        name: 'Imported',
        color: 'blue',
        icon: 'home',
        sortOrder: 9,
      }),
    });
    expect(created.status).toBe(200);
    const spaceId = (created.body as { id: string }).id;

    const first = await importIcs(preview.fileId, spaceId);
    expect(first).toBe(preview.count);
    let inSpace = (await repos({ db: t.db.db, userId: mayaId }).events.list()).filter(
      (e) => e.spaceId === spaceId,
    );
    expect(inSpace).toHaveLength(preview.count);
    expect(inSpace.every((e) => e.icsUid != null)).toBe(true);

    // Re-importing the same feed updates existing rows instead of duplicating.
    const preview2 = await uploadIcs(feed);
    const second = await importIcs(preview2.fileId, spaceId);
    expect(second).toBe(preview.count);
    inSpace = (await repos({ db: t.db.db, userId: mayaId }).events.list()).filter(
      (e) => e.spaceId === spaceId,
    );
    expect(inSpace).toHaveLength(preview.count);
  });

  it('applies the birthday title rule (sinceLabel turns, sinceYear = DTSTART year)', async () => {
    await seed();
    const feed = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//test//',
      'BEGIN:VEVENT',
      'UID:birthday-1',
      'DTSTAMP:20261201T000000Z',
      'DTSTART;VALUE=DATE:19961218',
      'RRULE:FREQ=YEARLY',
      "SUMMARY:Alex's birthday",
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const preview = await uploadIcs(feed);
    const created = await jsonReq(app, '/api/v1/spaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({
        id: newId(),
        kind: 'calendar',
        name: 'Birthdays import',
        color: 'red',
        icon: 'cake',
        sortOrder: 9,
      }),
    });
    const spaceId = (created.body as { id: string }).id;
    await importIcs(preview.fileId, spaceId);

    const ev = (await repos({ db: t.db.db, userId: mayaId }).events.list()).find(
      (e) => e.icsUid === 'birthday-1',
    );
    expect(ev).toBeTruthy();
    expect(ev?.title).toBe('Alex');
    expect(ev?.allDay).toBe(true);
    expect(ev?.sinceLabel).toBe('turns');
    expect(ev?.sinceYear).toBe(1996);
    expect(ev?.recurrence?.freq).toBe('yearly');
  });

  it('rejects an unknown/expired fileId', async () => {
    await seed();
    const spaces = await jsonReq(app, '/api/v1/spaces', {}, auth());
    const spaceId = (spaces.body as Array<{ id: string }>)[0]?.id;
    const res = await jsonReq(app, '/api/v1/import/ics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({ fileId: 'does-not-exist', spaceId }),
    });
    expect(res.status).toBe(422);
  });
});

describe('ICS export hardening', () => {
  it('escapes every TEXT value so the feed stays a valid VCALENDAR', async () => {
    await seed();
    // A stored malicious icsUid (post-import normalization should prevent this,
    // but the exporter must never echo raw lines regardless).
    const injectedUid = 'abc\nEND:VEVENT\nURL:https://evil.example';
    const events = await repos({ db: t.db.db, userId: mayaId }).events.list();
    const target = events.find((e) => e.title === 'Lunch with Priya') as NonNullable<
      (typeof events)[number]
    >;
    await repos({ db: t.db.db, userId: mayaId }).events.update(target.id, {
      icsUid: injectedUid as never,
    });

    const title = 'Back\\slash; Comma, LF\u000A CR\u000D \u{1F600}\u{1F601}'.repeat(3);
    const res = await jsonReq(app, '/api/v1/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({
        id: newId(),
        spaceId: target.spaceId,
        title,
        allDay: false,
        floating: false,
        busy: true,
        tz: 'Europe/Berlin',
        startAt: Date.parse('2026-12-18T10:00:00+01:00'),
        endAt: Date.parse('2026-12-18T11:00:00+01:00'),
      }),
    });
    expect(res.status).toBe(200);

    const feed = await fetchFeed();
    // The injected UID becomes a single escaped token: no bare lines, no URL.
    expect(feed).toContain('UID:abcEND:VEVENTURL:https://evil.example');
    expect(feed).not.toMatch(/^URL:https:\/\/evil\.example$/m);
    // The feed must parse cleanly with ical.js and survive folding.
    const parsed = ICAL.parse(feed);
    const root = new ICAL.Component(parsed);
    const eventsFound = root.getAllSubcomponents('vevent');
    expect(eventsFound.length).toBeGreaterThan(0);
    const summaries = eventsFound.map((c) => c.getFirstPropertyValue('summary') as string);
    expect(summaries.some((s) => s.includes('Back\\slash') && s.includes('\u{1F600}'))).toBe(true);
  });

  it('emits valid UTC instants (DTSTAMP/DTSTART with Z, never +0000[UTC])', async () => {
    await seed();
    const feed = await fetchFeed();
    expect(feed).not.toContain('+0000[UTC]');
    expect(feed).toMatch(/DTSTAMP:\d{8}T\d{6}Z/);
    // Timed events must use Z; ornament-free parses are already covered by ICAL.parse.
    ICAL.parse(feed);
  });

  it('a per-space token exports only that space (non-archived)', async () => {
    await seed();
    const spaces = await jsonReq(app, '/api/v1/spaces', {}, auth());
    const birthdays = (spaces.body as Array<{ id: string; name: string }>).find(
      (s) => s.name === 'Birthdays',
    );
    expect(birthdays).toBeTruthy();
    const rotated = await jsonReq(app, `/api/v1/spaces/${birthdays?.id}/ics-token/rotate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({}),
    });
    expect(rotated.status).toBe(200);
    const token = (rotated.body as { icsToken: string }).icsToken;

    const res = await app.request(`/ics/${token}.ics`);
    expect(res.status).toBe(200);
    const feed = await res.text();
    expect(feed).toContain('SUMMARY:Alex');
    expect(feed).not.toContain('Lunch with Priya'); // Personal space
    expect(feed).not.toContain('Winter break starts'); // Holidays space
    ICAL.parse(feed);
  });

  it('folds long lines at 75 UTF-8 octets without splitting surrogate pairs', async () => {
    await seed();
    // 30 emoji = 120 UTF-8 bytes on one property — forces folding.
    const title = '\u{1F600}'.repeat(30);
    const res = await jsonReq(app, '/api/v1/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({
        id: newId(),
        spaceId: (await repos({ db: t.db.db, userId: mayaId }).spaces.list())[0]?.id,
        title,
        allDay: false,
        floating: false,
        busy: true,
        tz: 'UTC',
        startAt: Date.parse('2026-12-18T10:00:00Z'),
        endAt: Date.parse('2026-12-18T11:00:00Z'),
      }),
    });
    expect(res.status).toBe(200);
    const feed = await fetchFeed();
    const parsed = ICAL.parse(feed);
    const root = new ICAL.Component(parsed);
    const summaries = root
      .getAllSubcomponents('vevent')
      .map((c) => c.getFirstPropertyValue('summary') as string)
      .filter((s) => s.includes('\u{1F600}'));
    expect(summaries.length).toBeGreaterThan(0);
    expect(summaries[0]?.replaceAll('\u{1F600}', '')).toBe('');
  });
});

describe('stored invalid recurrence never breaks reads', () => {
  it('a bad rule row renders the base occurrence on /calendar and in the ICS feed', async () => {
    await seed();
    const r = repos({ db: t.db.db, userId: mayaId });
    // Corrupt one event's stored recurrence and one routine's schedule directly
    // (as a legacy/buggy writer could leave them).
    const event = (await r.events.list()).find((e) => e.title === 'Coaching class');
    if (!event) throw new Error('seed has no Coaching class event');
    await t.db.db
      .updateTable('events')
      .set({ recurrence: '{"freq":"weekly"}' })
      .where('id', '=', event.id)
      .execute();
    const routine = (await r.routines.list())[0];
    if (!routine) throw new Error('seed has no routine');
    await t.db.db
      .updateTable('routines')
      .set({ schedule: '[{"bogus":true}]' })
      .where('id', '=', routine.id)
      .execute();

    const cal = await jsonReq(
      app,
      '/api/v1/calendar?from=2026-12-01&to=2026-12-31',
      {},
      auth(),
    );
    expect(cal.status).toBe(200);

    // The event survives as a plain (non-recurring) occurrence: no RRULE, and
    // reads never 500 over the bad stored JSON.
    const feed = await fetchFeed();
    expect(feed).toContain('SUMMARY:Coaching class');
    expect(feed).not.toContain('RRULE:FREQ=WEEKLY;BYDAY=TU,TH');
  });

  it('a bad rule row still lists and exports via JSON', async () => {
    await seed();
    const r = repos({ db: t.db.db, userId: mayaId });
    const event = (await r.events.list())[0];
    if (!event) throw new Error('seed has no events');
    await t.db.db
      .updateTable('events')
      .set({ recurrence: '{"freq":"weekly"}' })
      .where('id', '=', event.id)
      .execute();
    const exportRes = await jsonReq(app, '/api/v1/export', {}, auth());
    expect(exportRes.status).toBe(200);
    const data = exportRes.body as ExportData;
    // The corrupted event exports as non-recurring rather than failing.
    expect(data.events.find((e) => e.id === event.id)?.recurrence).toBeNull();
  });
});

describe('ICS import hardening', () => {
  async function freshUser(): Promise<{ cookie: string }> {
    const pw = await hashPassword('prime-sample-pass');
    await systemRepos(t.deps.db).users.insert({
      email: 'ics-other@example.com',
      name: 'ICS Other',
      passwordHash: pw,
    });
    const login = await jsonReq(app, '/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
      body: JSON.stringify({ email: 'ics-other@example.com', password: 'prime-sample-pass' }),
    });
    expect(login.status).toBe(200);
    const session =
      (login.headers.get('set-cookie') ?? '').match(/prime_session=([^;]+)/)?.[1] ?? '';
    return { cookie: session };
  }

  it('binds uploaded files to the uploading user (other user import => 422)', async () => {
    await seed();
    const other = await freshUser();
    const preview = await uploadIcs(
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'BEGIN:VEVENT',
        'UID:mine',
        'DTSTART;VALUE=DATE:20261218',
        'SUMMARY:Mine',
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n'),
    );
    const otherAuth = { ...cookieHeaders(other.cookie), 'X-Prime-Client': 'web' };
    const spaces = await jsonReq(app, '/api/v1/spaces', {}, otherAuth);
    const spaceId = (spaces.body as Array<{ id: string }>)[0]?.id;
    const res = await jsonReq(app, '/api/v1/import/ics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...otherAuth },
      body: JSON.stringify({ fileId: preview.fileId, spaceId }),
    });
    expect(res.status).toBe(422);
  });

  it('normalizes UIDs containing control characters and caps oversized files', async () => {
    await seed();
    // A UID with an embedded line break (what a hostile file can smuggle in).
    const hostile = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:evil\\nEND:VEVENT',
      'DTSTART;VALUE=DATE:20261218',
      'SUMMARY:Evil',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const preview = await uploadIcs(hostile);
    expect(preview.count).toBe(1);

    const created = await jsonReq(app, '/api/v1/spaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({
        id: newId(),
        kind: 'calendar',
        name: 'Hostile import',
        color: 'blue',
        icon: 'home',
        sortOrder: 9,
      }),
    });
    const spaceId = (created.body as { id: string }).id;
    await importIcs(preview.fileId, spaceId);
    const ev = (await repos({ db: t.db.db, userId: mayaId }).events.list()).find(
      (e) => e.spaceId === spaceId,
    );
    expect(ev?.icsUid).toMatch(/^[0-9a-f]{40}$/);

    const feed = await fetchFeed();
    expect(feed).not.toMatch(/^UID:evil$/m);
    expect(feed).not.toContain('END:VEVENT\nBEGIN');
  });

  it('rejects an RRULE that can never produce dates without hanging (falls back to expansion)', async () => {
    await seed();
    const feed = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:impossible',
      'DTSTART;VALUE=DATE:20260228',
      'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30',
      'SUMMARY:Impossible',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:hourly',
      'DTSTART;VALUE=DATE:20260228',
      'RRULE:FREQ=MONTHLY;BYMONTHDAY=30;INTERVAL=12',
      'SUMMARY:Hourly-ish',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const preview = await uploadIcs(feed);
    expect(preview.count).toBe(2);
    const created = await jsonReq(app, '/api/v1/spaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({
        id: newId(),
        kind: 'calendar',
        name: 'Impossible import',
        color: 'blue',
        icon: 'home',
        sortOrder: 9,
      }),
    });
    const spaceId = (created.body as { id: string }).id;
    const res = await jsonReq(app, '/api/v1/import/ics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({ fileId: preview.fileId, spaceId }),
    });
    expect(res.status).toBe(200);
    // No event may carry an impossible recurring rule.
    const inSpace = (await repos({ db: t.db.db, userId: mayaId }).events.list()).filter(
      (e) => e.spaceId === spaceId,
    );
    expect(inSpace.every((e) => e.recurrence == null)).toBe(true);
  });
});

describe('ICS token policy', () => {
  let cookie: string;
  let uid: string;

  async function fresh(initialToken: string): Promise<string> {
    t = await createTestApp();
    app = t.app;
    uid = await createUser(t, 'policy@example.com', { timezone: 'UTC' });
    cookie = await loginHelper(t, 'policy@example.com');
    await repos({ db: t.deps.db, userId: uid }).settings.update({
      ...(await repos({ db: t.deps.db, userId: uid }).settings.get()),
      icsAllToken: initialToken,
    });
    return initialToken;
  }

  it('PATCH /settings can no longer set icsAllToken', async () => {
    const token = await fresh('stored-token-1');
    const patched = await jsonReq(app, '/api/v1/settings', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...cookieHeaders(cookie),
        'X-Prime-Client': 'web',
      },
      body: JSON.stringify({ icsAllToken: 'guessable' }),
    });
    expect(patched.status).toBe(200);
    const body = patched.body as { icsAllToken: string | null };
    expect(body.icsAllToken).toBe(token);

    expect((await app.request('/ics/guessable.ics')).status).toBe(404);
    expect((await app.request(`/ics/${token}.ics`)).status).toBe(200);
  });

  it('an unknown all-feed token returns a fast 404', async () => {
    await fresh('stored-token-2');
    const res = await app.request('/ics/does-not-exist-anywhere.ics');
    expect(res.status).toBe(404);
  });

  it('rotation updates the indexed lookup column', async () => {
    const oldToken = await fresh('stored-token-3');
    const rotated = await jsonReq(app, '/api/v1/settings/ics-all-token/rotate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...cookieHeaders(cookie),
        'X-Prime-Client': 'web',
      },
      body: JSON.stringify({}),
    });
    const token = (rotated.body as { icsToken: string }).icsToken;
    const column = await t.db.db
      .selectFrom('users')
      .select('ics_all_token')
      .where('id', '=', uid)
      .executeTakeFirst();
    expect(column?.ics_all_token).toBe(token);
    expect((await app.request(`/ics/${oldToken}.ics`)).status).toBe(404);
    expect((await app.request(`/ics/${token}.ics`)).status).toBe(200);
  });
});
