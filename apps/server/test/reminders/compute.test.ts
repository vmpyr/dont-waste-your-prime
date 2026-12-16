import { afterEach, describe, expect, it } from 'vitest';
import { toInstant } from '@prime/core';
import { createTestApp, type TestApp } from '../app.ts';
import { createEvent, createProject, createSpace, createTask, createUser, rule } from './helpers.ts';
import { makeServiceCtx } from '../../src/services/context.ts';
import { cancelFor, extendHorizons, recomputeFor, snoozeNotification } from '../../src/services/reminders/compute.ts';

let t: TestApp;

afterEach(async () => {
  await t?.close();
});

describe('recomputeFor — rule resolution chain', () => {
  it('inherit: project defaults beat space, space beats settings; custom/none win directly', async () => {
    t = await createTestApp();
    t.clock.set(toInstant('2026-12-15', '00:00', 'UTC'));
    const userId = await createUser(t, 'a@example.com', {
      timezone: 'UTC',
      defaultReminders: [rule({ id: 'settings-rule' })],
    });
    const space = await createSpace(t, userId, { defaultReminders: [rule({ id: 'space-rule' })] });
    const project = await createProject(t, userId, space.id, { defaultReminders: [rule({ id: 'project-rule' })] });
    const ctx = makeServiceCtx(t.deps, userId);

    const inheritTask = await createTask(t, userId, space.id, {
      projectId: project.id,
      startAt: toInstant('2026-12-20', '10:00', 'UTC'),
    });
    await recomputeFor(ctx, { kind: 'task', id: inheritTask.id });
    let instances = await ctx.repos.reminderInstances.listForItem('task', inheritTask.id);
    expect(instances.map((i) => i.ruleId)).toEqual(['project-rule']);

    // project with empty defaults falls through to the space
    const emptyProject = await createProject(t, userId, space.id, { defaultReminders: [] });
    const spaceTask = await createTask(t, userId, space.id, {
      projectId: emptyProject.id,
      startAt: toInstant('2026-12-20', '10:00', 'UTC'),
    });
    await recomputeFor(ctx, { kind: 'task', id: spaceTask.id });
    instances = await ctx.repos.reminderInstances.listForItem('task', spaceTask.id);
    expect(instances.map((i) => i.ruleId)).toEqual(['space-rule']);

    // no project at all → space rule
    const noProject = await createTask(t, userId, space.id, { startAt: toInstant('2026-12-20', '10:00', 'UTC') });
    await recomputeFor(ctx, { kind: 'task', id: noProject.id });
    instances = await ctx.repos.reminderInstances.listForItem('task', noProject.id);
    expect(instances.map((i) => i.ruleId)).toEqual(['space-rule']);

    // space with empty defaults → settings rule
    const bareSpace = await createSpace(t, userId, { defaultReminders: [] });
    const settingsTask = await createTask(t, userId, bareSpace.id, {
      startAt: toInstant('2026-12-20', '10:00', 'UTC'),
    });
    await recomputeFor(ctx, { kind: 'task', id: settingsTask.id });
    instances = await ctx.repos.reminderInstances.listForItem('task', settingsTask.id);
    expect(instances.map((i) => i.ruleId)).toEqual(['settings-rule']);

    // custom → item's own rules
    const customTask = await createTask(t, userId, bareSpace.id, {
      remindersMode: 'custom',
      reminders: [rule({ id: 'custom-rule' })],
      startAt: toInstant('2026-12-20', '10:00', 'UTC'),
    });
    await recomputeFor(ctx, { kind: 'task', id: customTask.id });
    instances = await ctx.repos.reminderInstances.listForItem('task', customTask.id);
    expect(instances.map((i) => i.ruleId)).toEqual(['custom-rule']);

    // none → no instances
    const noneTask = await createTask(t, userId, bareSpace.id, {
      remindersMode: 'none',
      startAt: toInstant('2026-12-20', '10:00', 'UTC'),
    });
    await recomputeFor(ctx, { kind: 'task', id: noneTask.id });
    instances = await ctx.repos.reminderInstances.listForItem('task', noneTask.id);
    expect(instances).toEqual([]);
  });

  it('done/skipped/deleted items cancel pending and insert nothing', async () => {
    t = await createTestApp();
    t.clock.set(toInstant('2026-12-15', '00:00', 'UTC'));
    const userId = await createUser(t, 'b@example.com', {
      timezone: 'UTC',
      defaultReminders: [rule({ id: 'r-b' })],
    });
    const space = await createSpace(t, userId);
    const ctx = makeServiceCtx(t.deps, userId);

    const done = await createTask(t, userId, space.id, {
      status: 'done',
      startAt: toInstant('2026-12-20', '10:00', 'UTC'),
    });
    await recomputeFor(ctx, { kind: 'task', id: done.id });
    expect(await ctx.repos.reminderInstances.listForItem('task', done.id)).toEqual([]);

    const deleted = await createTask(t, userId, space.id, {
      startAt: toInstant('2026-12-20', '10:00', 'UTC'),
    });
    await recomputeFor(ctx, { kind: 'task', id: deleted.id });
    expect((await ctx.repos.reminderInstances.listForItem('task', deleted.id)).length).toBe(1);
    await ctx.repos.tasks.softDelete(deleted.id);
    await recomputeFor(ctx, { kind: 'task', id: deleted.id });
    const after = await ctx.repos.reminderInstances.listForItem('task', deleted.id);
    expect(after.every((i) => i.status === 'cancelled')).toBe(true);
  });

  it('cancelFor marks pending instances cancelled', async () => {
    t = await createTestApp();
    t.clock.set(toInstant('2026-12-15', '00:00', 'UTC'));
    const userId = await createUser(t, 'c@example.com', {
      timezone: 'UTC',
      defaultReminders: [rule({ id: 'r-c' })],
    });
    const space = await createSpace(t, userId);
    const task = await createTask(t, userId, space.id, { startAt: toInstant('2026-12-20', '10:00', 'UTC') });
    const ctx = makeServiceCtx(t.deps, userId);
    await recomputeFor(ctx, { kind: 'task', id: task.id });
    await cancelFor(ctx, { kind: 'task', id: task.id });
    const instances = await ctx.repos.reminderInstances.listForItem('task', task.id);
    expect(instances.length).toBe(1);
    expect(instances[0]?.status).toBe('cancelled');
  });
});

describe('quiet night', () => {
  it('defers a night fire to the next logical day start and records original_fire_at', async () => {
    t = await createTestApp();
    t.clock.set(toInstant('2026-12-15', '00:00', 'UTC'));
    const userId = await createUser(t, 'd@example.com', {
      timezone: 'UTC',
      quietNight: true,
      defaultReminders: [rule({ id: 'r-d' })],
    });
    const space = await createSpace(t, userId);
    const ctx = makeServiceCtx(t.deps, userId);

    const task = await createTask(t, userId, space.id, {
      startAt: toInstant('2026-12-16', '03:00', 'UTC'),
    });
    await recomputeFor(ctx, { kind: 'task', id: task.id });
    const instances = await ctx.repos.reminderInstances.listForItem('task', task.id);
    expect(instances.length).toBe(1);
    const instance = instances[0] as NonNullable<(typeof instances)[0]>;
    expect(instance.fireAt).toBe(toInstant('2026-12-16', '08:00', 'UTC'));
    expect(instance.originalFireAt).toBe(toInstant('2026-12-16', '02:50', 'UTC'));
    expect(instance.nightDelayed).toBe(true);

    // allowAtNight keeps the raw fire time
    const dayTask = await createTask(t, userId, space.id, {
      remindersMode: 'custom',
      reminders: [rule({ id: 'night-ok', allowAtNight: true })],
      startAt: toInstant('2026-12-16', '03:00', 'UTC'),
    });
    await recomputeFor(ctx, { kind: 'task', id: dayTask.id });
    const dayInstances = await ctx.repos.reminderInstances.listForItem('task', dayTask.id);
    expect(dayInstances[0]?.fireAt).toBe(toInstant('2026-12-16', '02:50', 'UTC'));
    expect(dayInstances[0]?.nightDelayed).toBe(false);
  });
});

describe('recurring horizon (events)', () => {
  const recurringEvent = () => ({
    allDay: true,
    floating: true,
    tz: 'UTC',
    startDate: '2026-12-16',
    recurrence: {
      preset: 'daily' as const,
      freq: 'daily' as const,
      interval: 1,
      startsOn: '2026-12-16',
      ends: { type: 'never' as const },
      exceptions: [],
    },
  });

  it('expands now→now+14d with occurrence keys and quiet-night handling', async () => {
    t = await createTestApp();
    t.clock.set(toInstant('2026-12-15', '00:00', 'UTC'));
    const userId = await createUser(t, 'e@example.com', {
      timezone: 'UTC',
      defaultReminders: [rule({ id: 'daily-1', offsetMin: undefined, anchor: 'start', daysBefore: 1, at: '09:00' })],
    });
    const space = await createSpace(t, userId);
    const event = await createEvent(t, userId, space.id, recurringEvent());
    const ctx = makeServiceCtx(t.deps, userId);

    await recomputeFor(ctx, { kind: 'event', id: event.id });
    const instances = await ctx.repos.reminderInstances.listForItem('event', event.id);
    // occurrences 2026-12-16..2026-12-29 (today's fire already passed and is filtered)
    expect(instances.length).toBe(14);
    expect(instances[0]?.occurrenceKey).toBe('2026-12-16');
    expect(instances[0]?.fireAt).toBe(toInstant('2026-12-15', '09:00', 'UTC'));
    const last = instances[instances.length - 1] as NonNullable<(typeof instances)[number]>;
    expect(last.occurrenceKey).toBe('2026-12-29');
    expect(last.fireAt).toBe(toInstant('2026-12-28', '09:00', 'UTC'));
  });

  it('extendHorizons slides the window and keeps sent instances', async () => {
    t = await createTestApp();
    t.clock.set(toInstant('2026-12-15', '00:00', 'UTC'));
    const userId = await createUser(t, 'f@example.com', {
      timezone: 'UTC',
      defaultReminders: [rule({ id: 'daily-2', offsetMin: undefined, anchor: 'start', daysBefore: 1, at: '09:00' })],
    });
    const space = await createSpace(t, userId);
    const event = await createEvent(t, userId, space.id, recurringEvent());
    const ctx = makeServiceCtx(t.deps, userId);

    await recomputeFor(ctx, { kind: 'event', id: event.id });
    const before = await ctx.repos.reminderInstances.listForItem('event', event.id);
    await ctx.repos.reminderInstances.markSent((before[0] as NonNullable<(typeof before)[0]>).id, t.deps.clock.now());

    t.clock.set(toInstant('2026-12-16', '00:00', 'UTC'));
    await extendHorizons(ctx);
    const after = await ctx.repos.reminderInstances.listForItem('event', event.id);
    const keys = after.map((i) => i.occurrenceKey);
    expect(keys).toContain('2026-12-30'); // window slid a day
    const first = before[0] as NonNullable<(typeof before)[0]>;
    const sent = after.filter((i) => i.id === first.id);
    expect(sent.length).toBe(1);
    expect(sent[0]?.status).toBe('sent');
    // no duplicate pending for the sent occurrence
    const dupe = after.filter((i) => i.occurrenceKey === first.occurrenceKey && i.status === 'pending');
    expect(dupe).toEqual([]);
  });

  it('extendHorizons preserves snoozed pending instances', async () => {
    t = await createTestApp();
    t.clock.set(toInstant('2026-12-15', '00:00', 'UTC'));
    const userId = await createUser(t, 'g@example.com', {
      timezone: 'UTC',
      defaultReminders: [rule({ id: 'daily-3', offsetMin: undefined, anchor: 'start', daysBefore: 1, at: '09:00' })],
    });
    const space = await createSpace(t, userId);
    const event = await createEvent(t, userId, space.id, recurringEvent());
    const ctx = makeServiceCtx(t.deps, userId);

    await recomputeFor(ctx, { kind: 'event', id: event.id });
    const instances = await ctx.repos.reminderInstances.listForItem('event', event.id);
    const first = instances[0] as NonNullable<(typeof instances)[0]>;
    await ctx.repos.reminderInstances.markSent(first.id, t.deps.clock.now());
    const notification = await ctx.repos.notifications.insert({
      kind: 'reminder',
      title: event.title,
      body: 'Reminder',
      itemKind: 'event',
      itemId: event.id,
      occurrenceKey: first.occurrenceKey,
    });
    await snoozeNotification(ctx, notification.id, { preset: '1h' });

    await extendHorizons(ctx);
    const after = await ctx.repos.reminderInstances.listForItem('event', event.id);
    const snoozed = after.filter((i) => i.snoozed && i.status === 'pending');
    expect(snoozed.length).toBe(1);
  });
});
