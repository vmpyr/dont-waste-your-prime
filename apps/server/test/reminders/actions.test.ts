import { afterEach, describe, expect, it } from 'vitest';
import { newId } from '@prime/contracts';
import { createTestApp, type TestApp } from '../app.ts';
import { createSpace, createTask, createUser, login, rule } from './helpers.ts';
import { makeServiceCtx } from '../../src/services/context.ts';
import { recomputeFor } from '../../src/services/reminders/compute.ts';
import { signActionToken } from '../../src/crypto/hmac.ts';
import {
  issueActionToken,
  setStartTimer,
  verifyNotifyToken,
} from '../../src/services/notify/actions.ts';
import { repos, systemRepos } from '../../src/repos/index.ts';
import { toInstant } from '@prime/core';

let t: TestApp;

afterEach(async () => {
  await t?.close();
  setStartTimer(null);
});

describe('action tokens', () => {
  it('round-trips and rejects expired/tampered/unknown tokens', async () => {
    t = await createTestApp();
    const now = 1_000_000_000;
    const payload = { uid: 'u1', nid: 'n1', action: 'snooze_10m' as const };
    const token = issueActionToken(t.deps.keys, payload.uid, payload.nid, payload.action, now);
    const verified = verifyNotifyToken(t.deps.keys, token, now + 1000);
    expect(verified).toMatchObject(payload);
    expect(verified?.exp).toBe(now + 48 * 3600 * 1000);

    expect(verifyNotifyToken(t.deps.keys, token, now + 49 * 3600 * 1000)).toBeNull();
    const tampered = token.slice(0, -2) + (token.endsWith('aa') ? 'bb' : 'aa');
    expect(verifyNotifyToken(t.deps.keys, tampered, now + 1000)).toBeNull();

    const badAction = signActionToken(
      { uid: 'u', nid: 'n', action: 'delete_all', exp: now + 1000, nonce: 'x' },
      t.deps.keys.hmacKey,
    );
    expect(verifyNotifyToken(t.deps.keys, badAction, now + 1000)).toBeNull();
  });
});

describe('POST /notify/action', () => {
  it('snoozes via a signed token without a session', async () => {
    t = await createTestApp();
    const userId = await createUser(t, 'm@example.com', {
      timezone: 'UTC',
      defaultReminders: [rule({ id: 'r-m' })],
    });
    const space = await createSpace(t, userId);
    const task = await createTask(t, userId, space.id, {
      startAt: toInstant('2026-12-20', '10:00', 'UTC'),
    });
    const ctx = makeServiceCtx(t.deps, userId);
    t.clock.set(toInstant('2026-12-20', '09:00', 'UTC'));
    await recomputeFor(ctx, { kind: 'task', id: task.id });
    const instances = await ctx.repos.reminderInstances.listForItem('task', task.id);
    const first = instances[0] as NonNullable<(typeof instances)[0]>;
    await ctx.repos.reminderInstances.markSent(first.id, t.deps.clock.now());
    const notification = await ctx.repos.notifications.insert({
      kind: 'reminder',
      title: task.title,
      body: 'Reminder',
      itemKind: 'task',
      itemId: task.id,
      occurrenceKey: null,
    });

    const token = issueActionToken(
      t.deps.keys,
      userId,
      notification.id,
      'snooze_1h',
      t.deps.clock.now(),
    );
    const res = await t.app.request(`/api/v1/notify/action?t=${encodeURIComponent(token)}`, {
      method: 'POST',
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    const after = await ctx.repos.reminderInstances.listForItem('task', task.id);
    const snoozed = after.find((i) => i.snoozed && i.status === 'pending');
    expect(snoozed).toBeTruthy();
    expect(snoozed?.fireAt).toBe(t.deps.clock.now() + 3600000);
    expect(snoozed?.ruleId).toBe(first.ruleId);
    expect((await ctx.repos.notifications.find(notification.id))?.readAt).not.toBeNull();
  });

  it('rejects expired and tampered tokens with 410', async () => {
    t = await createTestApp();
    const userId = await createUser(t, 'n@example.com', { timezone: 'UTC' });
    const expired = issueActionToken(
      t.deps.keys,
      userId,
      newId(),
      'snooze_10m',
      t.deps.clock.now() - 49 * 3600 * 1000,
    );
    const res = await t.app.request(`/api/v1/notify/action?t=${expired}`, { method: 'POST' });
    expect(res.status).toBe(410);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('token_invalid');

    const token = issueActionToken(t.deps.keys, userId, newId(), 'snooze_10m', t.deps.clock.now());
    const tampered = token.slice(0, -3) + 'xyz';
    const res2 = await t.app.request(`/api/v1/notify/action?t=${tampered}`, { method: 'POST' });
    expect(res2.status).toBe(410);
  });

  it('throttles after 5 failures (progressive backoff)', async () => {
    t = await createTestApp();
    const userId = await createUser(t, 'o@example.com', { timezone: 'UTC' });
    const token = issueActionToken(t.deps.keys, userId, newId(), 'snooze_10m', t.deps.clock.now());
    const tampered = token.slice(0, -3) + 'qwe';
    for (let i = 0; i < 6; i++) {
      const res = await t.app.request(`/api/v1/notify/action?t=${tampered}`, { method: 'POST' });
      expect(res.status).toBe(410);
    }
    const blocked = await t.app.request(`/api/v1/notify/action?t=${token}`, { method: 'POST' });
    expect(blocked.status).toBe(429);
    const body = (await blocked.json()) as {
      error: { code: string; details?: { retryAfter?: number } };
    };
    expect(body.error.code).toBe('rate_limited');
    expect(body.error.details?.retryAfter).toBeGreaterThan(0);
  });

  it('start_timer calls the injected timer fn and errors until wired', async () => {
    t = await createTestApp();
    const userId = await createUser(t, 'p@example.com', { timezone: 'UTC' });
    const space = await createSpace(t, userId);
    const task = await createTask(t, userId, space.id, {
      startAt: toInstant('2026-12-20', '10:00', 'UTC'),
    });
    const ctx = makeServiceCtx(t.deps, userId);
    const notification = await ctx.repos.notifications.insert({
      kind: 'reminder',
      title: task.title,
      body: 'Reminder',
      itemKind: 'task',
      itemId: task.id,
      occurrenceKey: null,
    });
    const token = issueActionToken(
      t.deps.keys,
      userId,
      notification.id,
      'start_timer',
      t.deps.clock.now(),
    );

    // not wired → 500
    setStartTimer(null);
    const err = await t.app.request(`/api/v1/notify/action?t=${token}`, { method: 'POST' });
    expect(err.status).toBe(500);

    // wired → ok + notification read
    let started: string | null = null;
    setStartTimer(async (c, taskId) => {
      started = taskId;
      await repos({ db: c.db, userId: c.userId }).tasks.update(taskId, { status: 'in_progress' });
    });
    const ok = await t.app.request(`/api/v1/notify/action?t=${token}`, { method: 'POST' });
    expect(ok.status).toBe(200);
    expect(started).toBe(task.id);
    expect((await ctx.repos.notifications.find(notification.id))?.readAt).not.toBeNull();
  });

  it('snooze action on a missing notification is 404', async () => {
    t = await createTestApp();
    const userId = await createUser(t, 'q@example.com', { timezone: 'UTC' });
    const token = issueActionToken(t.deps.keys, userId, newId(), 'snooze_10m', t.deps.clock.now());
    const res = await t.app.request(`/api/v1/notify/action?t=${token}`, { method: 'POST' });
    expect(res.status).toBe(404);
  });

  it('rejects a second use of the same token with 410', async () => {
    t = await createTestApp();
    const userId = await createUser(t, 's@example.com', { timezone: 'UTC' });
    const space = await createSpace(t, userId);
    await createTask(t, userId, space.id, { startAt: toInstant('2026-12-20', '10:00', 'UTC') });
    const ctx = makeServiceCtx(t.deps, userId);
    const notification = await ctx.repos.notifications.insert({
      kind: 'reminder',
      title: 'T',
      body: 'R',
      itemKind: null,
      itemId: null,
      occurrenceKey: null,
    });
    const token = issueActionToken(
      t.deps.keys,
      userId,
      notification.id,
      'snooze_10m',
      t.deps.clock.now(),
    );
    const first = await t.app.request(`/api/v1/notify/action?t=${token}`, { method: 'POST' });
    expect(first.status).toBe(200);
    const second = await t.app.request(`/api/v1/notify/action?t=${token}`, { method: 'POST' });
    expect(second.status).toBe(410);
    expect(((await second.json()) as { error: { code: string } }).error.code).toBe('token_invalid');
  });

  it('rejects tokens for disabled users with 410', async () => {
    t = await createTestApp();
    const userId = await createUser(t, 'v@example.com', { timezone: 'UTC' });
    const ctx = makeServiceCtx(t.deps, userId);
    const notification = await ctx.repos.notifications.insert({
      kind: 'reminder',
      title: 'T',
      body: 'R',
      itemKind: null,
      itemId: null,
      occurrenceKey: null,
    });
    const token = issueActionToken(
      t.deps.keys,
      userId,
      notification.id,
      'snooze_10m',
      t.deps.clock.now(),
    );
    await systemRepos(t.deps.db).users.update(userId, { status: 'disabled' });
    const res = await t.app.request(`/api/v1/notify/action?t=${token}`, { method: 'POST' });
    expect(res.status).toBe(410);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('token_invalid');
  });

  it('snoozeNotification via the authenticated route returns the read DTO', async () => {
    t = await createTestApp();
    const userId = await createUser(t, 'r@example.com', { timezone: 'UTC' });
    const space = await createSpace(t, userId);
    const task = await createTask(t, userId, space.id, {
      startAt: toInstant('2026-12-20', '10:00', 'UTC'),
    });
    const ctx = makeServiceCtx(t.deps, userId);
    const notification = await ctx.repos.notifications.insert({
      kind: 'reminder',
      title: task.title,
      body: 'Reminder',
      itemKind: 'task',
      itemId: task.id,
      occurrenceKey: null,
    });
    const cookie = await login(t, 'r@example.com');
    const res = await t.app.request(`/api/v1/notifications/${notification.id}/snooze`, {
      method: 'POST',
      headers: {
        cookie: `prime_session=${cookie}`,
        'Content-Type': 'application/json',
        'X-Prime-Client': 'web',
      },
      body: JSON.stringify({ preset: 'tomorrow' }),
    });
    expect(res.status).toBe(200);
    const dto = (await res.json()) as { id: string; readAt: number | null };
    expect(dto.id).toBe(notification.id);
    expect(dto.readAt).not.toBeNull();
    const snoozed = (await ctx.repos.reminderInstances.listForItem('task', task.id)).find(
      (i) => i.snoozed,
    );
    expect(snoozed).toBeTruthy();
  });
});
