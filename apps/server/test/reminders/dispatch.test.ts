import { afterEach, describe, expect, it } from 'vitest';
import { toInstant } from '@prime/core';
import type { ChannelKind } from '@prime/contracts';
import { aesEncrypt } from '../../src/crypto/aesgcm.ts';
import { repos } from '../../src/repos/index.ts';
import type { ChannelDomain } from '../../src/repos/reminders.ts';
import type { OutboundMessage, ChannelTransport, DeliveryResult } from '../../src/services/notify/deliver.ts';
import { remindersDispatch } from '../../src/jobs/remindersDispatch.ts';
import { makeServiceCtx } from '../../src/services/context.ts';
import { recomputeFor } from '../../src/services/reminders/compute.ts';
import { createTestApp, type TestApp } from '../app.ts';
import { createEvent, createSpace, createTask, createUser, rule } from './helpers.ts';

class MockTransport implements ChannelTransport {
  kind: ChannelKind;
  result: DeliveryResult = { ok: true };
  calls: { channel: ChannelDomain; message: OutboundMessage }[] = [];
  constructor(kind: ChannelKind) {
    this.kind = kind;
  }
  async send(channel: ChannelDomain, message: OutboundMessage): Promise<DeliveryResult> {
    this.calls.push({ channel, message });
    return this.result;
  }
}

let t: TestApp;

afterEach(async () => {
  await t?.close();
});

async function createChannelRow(
  t: TestApp,
  userId: string,
  kind: ChannelKind,
  config: Record<string, unknown>,
): Promise<ChannelDomain> {
  return repos({ db: t.deps.db, userId }).notificationChannels.insert({
    kind,
    name: kind,
    config: aesEncrypt(JSON.stringify(config), t.deps.keys.aesKey),
  });
}

async function dispatchTransports(): Promise<{ webpush: MockTransport; ntfy: MockTransport; gotify: MockTransport }> {
  const webpush = new MockTransport('webpush');
  const ntfy = new MockTransport('ntfy');
  const gotify = new MockTransport('gotify');
  await remindersDispatch(t.deps, { webpush, ntfy, gotify });
  return { webpush, ntfy, gotify };
}

describe('reminders.dispatch', () => {
  it('creates a notification, delivers to channels, publishes SSE, marks sent', async () => {
    t = await createTestApp();
    t.clock.set(toInstant('2026-12-15', '00:00', 'UTC'));
    const userId = await createUser(t, 'h@example.com', {
      timezone: 'UTC',
      defaultReminders: [rule({ id: 'r-dispatch' })],
    });
    const space = await createSpace(t, userId);
    const events: unknown[] = [];
    await t.deps.bus.subscribe(userId, { send: (event) => events.push(event) });
    await createChannelRow(t, userId, 'ntfy', { server: 'https://ntfy.example', topic: 't' });
    const task = await createTask(t, userId, space.id, { startAt: toInstant('2026-12-15', '10:00', 'UTC') });
    await recomputeFor(makeServiceCtx(t.deps, userId), { kind: 'task', id: task.id });

    // fire at 09:50; run the tick at 09:55
    t.clock.set(toInstant('2026-12-15', '09:55', 'UTC'));
    const { ntfy } = await dispatchTransports();

    const ctx = makeServiceCtx(t.deps, userId);
    const instances = await ctx.repos.reminderInstances.listForItem('task', task.id);
    expect(instances[0]?.status).toBe('sent');
    expect(instances[0]?.sentAt).toBe(toInstant('2026-12-15', '09:55', 'UTC'));

    const notifications = await ctx.repos.notifications.list();
    expect(notifications.length).toBe(1);
    expect(notifications[0]).toMatchObject({ title: 'Task', kind: 'reminder', itemKind: 'task', itemId: task.id });
    expect(notifications[0]?.body).toBe('Starts in 10m');

    const sse = events.find((e) => (e as { type: string }).type === 'notification') as {
      type: string;
      notification: { id: string };
    };
    expect(sse.notification.id).toBe(notifications[0]?.id);

    expect(ntfy.calls.length).toBe(1);
    expect(ntfy.calls[0]?.message.nid).toBe(notifications[0]?.id);
    expect(ntfy.calls[0]?.message.url).toBe(`http://localhost:8080/calendar?item=task:${task.id}`);
    expect(ntfy.calls[0]?.message.completeUrl).toBe(
      `http://localhost:8080/calendar?item=task:${task.id}&complete=1`,
    );
    expect(ntfy.calls[0]?.message.startTimerToken).toBeTruthy();
    expect(ntfy.calls[0]?.message.snoozeToken).toBeTruthy();
  });

  it('cancels due instances for done tasks and creates no notification', async () => {
    t = await createTestApp();
    t.clock.set(toInstant('2026-12-15', '00:00', 'UTC'));
    const userId = await createUser(t, 'i@example.com', {
      timezone: 'UTC',
      defaultReminders: [rule({ id: 'r-done' })],
    });
    const space = await createSpace(t, userId);
    const ctx = makeServiceCtx(t.deps, userId);
    const task = await createTask(t, userId, space.id, { startAt: toInstant('2026-12-15', '10:00', 'UTC') });
    await recomputeFor(ctx, { kind: 'task', id: task.id });
    t.clock.set(toInstant('2026-12-15', '09:55', 'UTC'));
    await ctx.repos.tasks.update(task.id, { status: 'done' });

    await dispatchTransports();

    const instances = await ctx.repos.reminderInstances.listForItem('task', task.id);
    expect(instances[0]?.status).toBe('cancelled');
    expect((await ctx.repos.notifications.list()).length).toBe(0);
  });

  it('deleted events cancel their due instances', async () => {
    t = await createTestApp();
    t.clock.set(toInstant('2026-12-15', '00:00', 'UTC'));
    const userId = await createUser(t, 'j@example.com', {
      timezone: 'UTC',
      defaultReminders: [rule({ id: 'r-del' })],
    });
    const space = await createSpace(t, userId);
    const ctx = makeServiceCtx(t.deps, userId);
    const event = await createEvent(t, userId, space.id, {
      startAt: toInstant('2026-12-15', '10:00', 'UTC'),
      endAt: toInstant('2026-12-15', '11:00', 'UTC'),
    });
    await recomputeFor(ctx, { kind: 'event', id: event.id });
    t.clock.set(toInstant('2026-12-15', '09:55', 'UTC'));
    await ctx.repos.events.softDelete(event.id);

    await dispatchTransports();

    const instances = await ctx.repos.reminderInstances.listForItem('event', event.id);
    expect(instances[0]?.status).toBe('cancelled');
    expect((await ctx.repos.notifications.list()).length).toBe(0);
  });

  it('web-push 404/410 deletes the channel', async () => {
    t = await createTestApp();
    t.clock.set(toInstant('2026-12-15', '00:00', 'UTC'));
    const userId = await createUser(t, 'k@example.com', {
      timezone: 'UTC',
      defaultReminders: [rule({ id: 'r-push' })],
    });
    const space = await createSpace(t, userId);
    const ctx = makeServiceCtx(t.deps, userId);
    const task = await createTask(t, userId, space.id, { startAt: toInstant('2026-12-15', '10:00', 'UTC') });
    await recomputeFor(ctx, { kind: 'task', id: task.id });
    const pushChannel = await createChannelRow(t, userId, 'webpush', {
      deviceName: 'Firefox',
      subscription: { endpoint: 'https://push.example.com/1', keys: { p256dh: 'a', auth: 'b' } },
    });

    const webpush = new MockTransport('webpush');
    webpush.result = { ok: false, error: 'gone', gone: true };
    t.clock.set(toInstant('2026-12-15', '09:55', 'UTC'));
    await remindersDispatch(t.deps, {
      webpush,
      ntfy: new MockTransport('ntfy'),
      gotify: new MockTransport('gotify'),
    });

    expect(webpush.calls.length).toBe(1);
    expect(webpush.calls[0]?.channel.id).toBe(pushChannel.id);
    expect(await ctx.repos.notificationChannels.find(pushChannel.id)).toBeNull();
    const instances = await ctx.repos.reminderInstances.listForItem('task', task.id);
    expect(instances[0]?.status).toBe('sent');
    expect((await ctx.repos.notifications.list()).length).toBe(1);
  });

  it('rule channel ids restrict delivery to the listed channels', async () => {
    t = await createTestApp();
    t.clock.set(toInstant('2026-12-15', '00:00', 'UTC'));
    const userId = await createUser(t, 'l@example.com', { timezone: 'UTC' });
    const space = await createSpace(t, userId);
    const ctx = makeServiceCtx(t.deps, userId);
    const ntfyA = await createChannelRow(t, userId, 'ntfy', { server: 'https://a.example', topic: 'a' });
    const ntfyB = await createChannelRow(t, userId, 'ntfy', { server: 'https://b.example', topic: 'b' });
    const task = await createTask(t, userId, space.id, {
      remindersMode: 'custom',
      reminders: [rule({ id: 'r-list', channels: [ntfyB.id] })],
      startAt: toInstant('2026-12-15', '10:00', 'UTC'),
    });
    await recomputeFor(ctx, { kind: 'task', id: task.id });
    t.clock.set(toInstant('2026-12-15', '09:55', 'UTC'));

    const { ntfy } = await dispatchTransports();
    expect(ntfy.calls.map((c) => c.channel.id)).toEqual([ntfyB.id]);
    expect(ntfy.calls.some((c) => c.channel.id === ntfyA.id)).toBe(false);
  });
});
