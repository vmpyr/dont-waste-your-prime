import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { newId } from '@prime/contracts';
import { createTestApp, setupInstance, jsonReq, cookieHeaders, type TestApp } from '../app.ts';
import { runSampleSeed } from '../../src/seed/index.ts';
import { repos, systemRepos } from '../../src/repos/index.ts';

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

const auth = (): Record<string, string> => ({ ...cookieHeaders(mayaCookie), 'X-Prime-Client': 'web' });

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
    expect(feed).toContain('DTSTART;VALUE=DATE:20261218'); // Alex's birthday (floating, all-day)
    expect(feed).toContain('SUMMARY:Alex\'s birthday');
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
      body: JSON.stringify({ id: newId(), kind: 'calendar', name: 'Imported', color: 'blue', icon: 'home', sortOrder: 9 }),
    });
    expect(created.status).toBe(200);
    const spaceId = (created.body as { id: string }).id;

    const first = await importIcs(preview.fileId, spaceId);
    expect(first).toBe(preview.count);
    let inSpace = (await repos({ db: t.db.db, userId: mayaId }).events.list()).filter((e) => e.spaceId === spaceId);
    expect(inSpace).toHaveLength(preview.count);
    expect(inSpace.every((e) => e.icsUid != null)).toBe(true);

    // Re-importing the same feed updates existing rows instead of duplicating.
    const preview2 = await uploadIcs(feed);
    const second = await importIcs(preview2.fileId, spaceId);
    expect(second).toBe(preview.count);
    inSpace = (await repos({ db: t.db.db, userId: mayaId }).events.list()).filter((e) => e.spaceId === spaceId);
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
      'SUMMARY:Alex\'s birthday',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const preview = await uploadIcs(feed);
    const created = await jsonReq(app, '/api/v1/spaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth() },
      body: JSON.stringify({ id: newId(), kind: 'calendar', name: 'Birthdays import', color: 'red', icon: 'cake', sortOrder: 9 }),
    });
    const spaceId = (created.body as { id: string }).id;
    await importIcs(preview.fileId, spaceId);

    const ev = (await repos({ db: t.db.db, userId: mayaId }).events.list()).find((e) => e.icsUid === 'birthday-1');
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
