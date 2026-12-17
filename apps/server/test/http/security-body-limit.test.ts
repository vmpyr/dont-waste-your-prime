import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { newId } from '@prime/contracts';
import { systemRepos } from '../../src/repos/index.ts';
import { createPat, createTestApp, type TestApp } from '../app.ts';

// Body-size limits: 1 MB globally for /api/v1, 5 MB for the ICS multipart
// preview and 20 MB for JSON imports — over-limit requests get a 413 with the
// standard error shape (and the usual security headers).

const MB = 1024 * 1024;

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

async function bearerToken(): Promise<string> {
  const u = await systemRepos(t.db.db).users.insert({
    email: `u-${Date.now()}@example.com`,
    name: 'U',
    passwordHash: 'x',
  });
  return createPat(t.db, u.id, 'rw');
}

describe('request body limits', () => {
  it('rejects a >1 MB JSON body on a normal endpoint with 413 + error shape', async () => {
    await fresh();
    const token = await bearerToken();
    const res = await app.request('/api/v1/tasks', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: newId(), spaceId: 's', title: 'x'.repeat(1.2 * MB) }),
    });
    expect(res.status).toBe(413);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.message.toLowerCase()).toContain('payload too large');
    // 413 responses still carry the security headers + request id.
    expect(res.headers.get('X-Request-Id')).toBeTruthy();
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
  });

  it('allows a 2 MB body on /import/json (20 MB route limit)', async () => {
    await fresh();
    const token = await bearerToken();
    const res = await app.request('/api/v1/import/json', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: 'x'.repeat(2 * MB) }),
    });
    // The body passes the 20 MB limit; zod then rejects the blob (422).
    expect(res.status).not.toBe(413);
    expect(res.status).toBe(422);
  });

  it('rejects a >20 MB body on /import/json with 413', async () => {
    await fresh();
    const token = await bearerToken();
    const res = await app.request('/api/v1/import/json', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: 'x'.repeat(21 * MB) }),
    });
    expect(res.status).toBe(413);
  });

  it('rejects a >5 MB multipart body on /import/ics/preview with 413', async () => {
    await fresh();
    const token = await bearerToken();
    const form = new FormData();
    form.append('file', new Blob([icsWithEvents(60_000)]), 'huge.ics');
    const res = await app.request('/api/v1/import/ics/preview', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    expect(res.status).toBe(413);
  });

  it('accepts a <5 MB multipart body on /import/ics/preview', async () => {
    await fresh();
    const token = await bearerToken();
    const form = new FormData();
    form.append('file', new Blob([icsWithEvents(100)]), 'small.ics');
    const res = await app.request('/api/v1/import/ics/preview', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { count: number; fileId?: string };
    expect(body.count).toBe(100);
    expect(body.fileId).toBeTruthy();
  });
});

const EVENT = [
  'BEGIN:VEVENT',
  'UID:ev-{i}@test',
  'DTSTAMP:20261216T100000Z',
  'DTSTART:20261220T100000Z',
  'DTEND:20261220T110000Z',
  'SUMMARY:Test event',
  'END:VEVENT',
].join('\r\n');

function icsWithEvents(n: number): string {
  const events: string[] = [];
  for (let i = 0; i < n; i++) {
    events.push(EVENT.replace('{i}', String(i)));
  }
  return `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//prime//test\r\n${events.join('\r\n')}\r\nEND:VCALENDAR\r\n`;
}
