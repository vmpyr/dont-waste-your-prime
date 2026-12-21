import { afterEach, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DEFAULT_SETTINGS, newId } from '@prime/contracts';
import { createTestApp, setupInstance, type TestApp } from '../app.ts';
import { createSpace, createTask, createUser, login, rule } from './helpers.ts';
import { makeServiceCtx } from '../../src/services/context.ts';
import { recomputeFor } from '../../src/services/reminders/compute.ts';
import { aesDecrypt } from '../../src/crypto/aesgcm.ts';
import { toInstant } from '@prime/core';

let t: TestApp;

afterEach(async () => {
  await t?.close();
});

const jsonHeaders = (cookie: string): Record<string, string> => ({
  cookie: `prime_session=${cookie}`,
  'Content-Type': 'application/json',
  'X-Prime-Client': 'web',
});

interface LocalServer {
  close(): void;
  bodies: string[];
  port: number;
}

async function localHttpServer(): Promise<LocalServer> {
  const bodies: string[] = [];
  const server: Server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      bodies.push(raw);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{}');
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = (server.address() as AddressInfo).port;
  return {
    close: () => server.close(),
    bodies,
    port,
  };
}

describe('channels CRUD + encryption', () => {
  it('creates, lists, patches, tests, deletes; config is encrypted at rest and redacted', async () => {
    t = await createTestApp({ notifyAllowPrivate: true });
    const s = await setupInstance(t.app);
    const cookie = s.cookie;
    const local = await localHttpServer();

    const create = await t.app.request('/api/v1/channels', {
      method: 'POST',
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        baseVersion: 0,
        id: newId(),
        kind: 'ntfy',
        name: 'ntfy alerts',
        config: { server: `http://127.0.0.1:${local.port}`, topic: 'alerts', token: 'sekret' },
      }),
    });
    expect(create.status).toBe(200);
    const created = (await create.json()) as {
      id: string;
      kind: string;
      name: string;
      version: number;
      config: { server: string; topic: string; hasToken: boolean };
    };
    expect(created.kind).toBe('ntfy');
    expect(created.config).toEqual({
      server: `http://127.0.0.1:${local.port}`,
      topic: 'alerts',
      hasToken: true,
    });
    expect('token' in created.config).toBe(false);

    // encrypted at rest: the stored blob is not the plaintext JSON and round-trips
    const raw = await t.db.db
      .selectFrom('notification_channels')
      .select('config')
      .where('id', '=', created.id)
      .executeTakeFirst();
    expect(raw?.config).not.toContain('sekret');
    expect(raw?.config).not.toContain('alerts');
    expect(JSON.parse(aesDecrypt(raw?.config ?? '', t.deps.keys.aesKey))).toEqual({
      server: `http://127.0.0.1:${local.port}`,
      topic: 'alerts',
      token: 'sekret',
    });

    const list = await t.app.request('/api/v1/channels', {
      headers: { cookie: `prime_session=${cookie}` },
    });
    expect(list.status).toBe(200);
    expect(((await list.json()) as unknown[]).length).toBe(1);

    const patch = await t.app.request(`/api/v1/channels/${created.id}`, {
      method: 'PATCH',
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ name: 'renamed', config: { token: '' }, baseVersion: created.version }),
    });
    expect(patch.status).toBe(200);
    const patched = (await patch.json()) as { name: string; config: { hasToken: boolean } };
    expect(patched.name).toBe('renamed');
    expect(patched.config.hasToken).toBe(false);
    // up-to-date baseVersion must not be flagged as a conflict (the local lww
    // used to compare against the post-update version)
    expect(patch.headers.get('x-prime-conflict')).toBeNull();

    // stale baseVersion → conflict marker + header
    const stale = await t.app.request(`/api/v1/channels/${created.id}`, {
      method: 'PATCH',
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ name: 'stale', baseVersion: 0 }),
    });
    expect(stale.headers.get('x-prime-conflict')).toBe('overwritten');

    // /test posts to the local server
    const testRes = await t.app.request(`/api/v1/channels/${created.id}/test`, {
      method: 'POST',
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ baseVersion: 0 }),
    });
    const testBody = (await testRes.json()) as { ok: boolean; error?: string };
    expect(testBody.ok).toBe(true);
    expect(local.bodies.length).toBe(1);
    expect(JSON.parse(local.bodies[0] ?? '{}')).toMatchObject({
      topic: 'alerts',
      title: 'Prime test',
    });

    const del = await t.app.request(`/api/v1/channels/${created.id}`, {
      method: 'DELETE',
      headers: jsonHeaders(cookie),
      body: JSON.stringify({}),
    });
    expect(del.status).toBe(200);
    const afterDelete = await t.app.request('/api/v1/channels', {
      headers: { cookie: `prime_session=${cookie}` },
    });
    expect(((await afterDelete.json()) as unknown[]).length).toBe(0);
    local.close();
  });

  it('webpush channels upsert by endpoint and redact to deviceName', async () => {
    t = await createTestApp({ notifyAllowPrivate: true });
    const s = await setupInstance(t.app);
    const cookie = s.cookie;
    const body = {
      baseVersion: 0,
      deviceName: 'Firefox on Linux',
      subscription: {
        endpoint: 'https://push.example.com/dev1',
        keys: { p256dh: 'k1', auth: 'a1' },
      },
    };
    const first = await t.app.request('/api/v1/channels/webpush', {
      method: 'POST',
      headers: jsonHeaders(cookie),
      body: JSON.stringify(body),
    });
    expect(first.status).toBe(200);
    const dto = (await first.json()) as { kind: string; config: { deviceName: string } };
    expect(dto.kind).toBe('webpush');
    expect(dto.config).toEqual({ deviceName: 'Firefox on Linux' });

    // same endpoint again → update, still one channel
    const again = await t.app.request('/api/v1/channels/webpush', {
      method: 'POST',
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ ...body, deviceName: 'Firefox on macOS' }),
    });
    expect(again.status).toBe(200);
    const list = await t.app.request('/api/v1/channels', {
      headers: { cookie: `prime_session=${cookie}` },
    });
    const channels = (await list.json()) as { kind: string; config: { deviceName: string } }[];
    expect(channels.length).toBe(1);
    expect(channels[0]?.config.deviceName).toBe('Firefox on macOS');
  });
});

describe('notifications list/read/snooze', () => {
  it('cursor-paginates, read-all, read, snooze', async () => {
    t = await createTestApp();
    const s = await setupInstance(t.app);
    const cookie = s.cookie;
    const ctx = makeServiceCtx(t.deps, s.adminId);
    for (let i = 0; i < 5; i++) {
      await ctx.repos.notifications.insert({ kind: 'reminder', title: `n${i}`, body: 'b' });
    }

    const page1 = await t.app.request('/api/v1/notifications?limit=2', {
      headers: { cookie: `prime_session=${cookie}` },
    });
    const p1 = (await page1.json()) as { items: { title: string }[]; nextCursor: string | null };
    expect(p1.items.length).toBe(2);
    expect(p1.nextCursor).toBeTruthy();

    const page2 = await t.app.request(
      `/api/v1/notifications?limit=2&cursor=${encodeURIComponent(p1.nextCursor ?? '')}`,
      {
        headers: { cookie: `prime_session=${cookie}` },
      },
    );
    const p2 = (await page2.json()) as { items: unknown[]; nextCursor: string | null };
    expect(p2.items.length).toBe(2);
    expect(p2.nextCursor).toBeTruthy();

    const page3 = await t.app.request(
      `/api/v1/notifications?limit=2&cursor=${encodeURIComponent(p2.nextCursor ?? '')}`,
      {
        headers: { cookie: `prime_session=${cookie}` },
      },
    );
    const p3 = (await page3.json()) as { items: unknown[]; nextCursor: string | null };
    expect(p3.items.length).toBe(1);
    expect(p3.nextCursor).toBeNull();

    const all = (await ctx.repos.notifications.list()).sort((a, b) => b.createdAt - a.createdAt);
    const target = all[0] as NonNullable<(typeof all)[0]>;
    const read = await t.app.request(`/api/v1/notifications/${target.id}/read`, {
      method: 'POST',
      headers: jsonHeaders(cookie),
      body: JSON.stringify({}),
    });
    expect(read.status).toBe(200);
    expect(((await read.json()) as { readAt: number | null }).readAt).not.toBeNull();

    const readAll = await t.app.request('/api/v1/notifications/read-all', {
      method: 'POST',
      headers: jsonHeaders(cookie),
      body: JSON.stringify({}),
    });
    expect(readAll.status).toBe(200);
    expect((await ctx.repos.notifications.list()).every((n) => n.readAt != null)).toBe(true);

    await ctx.repos.settings.update({
      ...DEFAULT_SETTINGS,
      defaultReminders: [rule({ id: 'r-http' })],
    });
    t.clock.set(toInstant('2026-12-20', '09:00', 'UTC'));
    const task = await createTask(t, s.adminId, (await createSpace(t, s.adminId)).id, {
      startAt: toInstant('2026-12-20', '10:00', 'UTC'),
    });
    await recomputeFor(ctx, { kind: 'task', id: task.id });
    const instances = await ctx.repos.reminderInstances.listForItem('task', task.id);
    const first = instances[0] as NonNullable<(typeof instances)[0]>;
    await ctx.repos.reminderInstances.markSent(first.id, t.deps.clock.now());
    const note = await ctx.repos.notifications.insert({
      kind: 'reminder',
      title: task.title,
      body: 'b',
      itemKind: 'task',
      itemId: task.id,
      occurrenceKey: null,
    });
    const snooze = await t.app.request(`/api/v1/notifications/${note.id}/snooze`, {
      method: 'POST',
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ preset: '10m' }),
    });
    expect(snooze.status).toBe(200);
    const snoozed = (await ctx.repos.reminderInstances.listForItem('task', task.id)).find(
      (i) => i.snoozed,
    );
    expect(snoozed).toBeTruthy();
    expect(snoozed?.fireAt).toBe(t.deps.clock.now() + 10 * 60000);
  });
});

describe('isolation', () => {
  it('user B cannot read or mutate user A channels/notifications', async () => {
    t = await createTestApp();
    const s = await setupInstance(t.app);
    const ctxA = makeServiceCtx(t.deps, s.adminId);
    const channel = await ctxA.repos.notificationChannels.insert({
      kind: 'ntfy',
      name: 'A',
      config: 'enc',
    });
    const note = await ctxA.repos.notifications.insert({
      kind: 'reminder',
      title: 'A note',
      body: 'b',
    });

    await createUser(t, 'b@example.com', { timezone: 'UTC' });
    const bCookie = await login(t, 'b@example.com');

    const channels = await t.app.request('/api/v1/channels', {
      headers: { cookie: `prime_session=${bCookie}` },
    });
    expect(((await channels.json()) as unknown[]).length).toBe(0);
    const notes = await t.app.request('/api/v1/notifications', {
      headers: { cookie: `prime_session=${bCookie}` },
    });
    expect(((await notes.json()) as { items: unknown[] }).items.length).toBe(0);

    for (const [method, path, body] of [
      ['GET', `/api/v1/channels/${channel.id}`, undefined],
      ['PATCH', `/api/v1/channels/${channel.id}`, JSON.stringify({ name: 'x' })],
      ['DELETE', `/api/v1/channels/${channel.id}`, JSON.stringify({})],
      ['POST', `/api/v1/notifications/${note.id}/read`, JSON.stringify({})],
      ['POST', `/api/v1/notifications/${note.id}/snooze`, JSON.stringify({ preset: '1h' })],
    ] as const) {
      const res = await t.app.request(path, {
        method,
        headers: jsonHeaders(bCookie),
        body,
      });
      expect(res.status, `${method} ${path}`).toBe(404);
    }

    // A's data untouched by B's 404s
    expect((await ctxA.repos.notificationChannels.find(channel.id))?.name).toBe('A');
    expect((await ctxA.repos.notifications.find(note.id))?.readAt).toBeNull();
  });
});
