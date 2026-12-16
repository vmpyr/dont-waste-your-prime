import type { ReminderItemRef, ReminderRule, UserSettings, Weekday } from '@prime/contracts';
import {
  addDays,
  applyQuietNight,
  effectiveRules,
  expandDates,
  fireTimes,
  resolveLocalDateTime,
  snoozeUntil,
  toInstant,
  toLocal,
} from '@prime/core';
import type { ReminderItemLike, ReminderSettingsLike } from '@prime/core';
import type { ServiceCtx } from '../context.ts';
import type { TaskDomain } from '../../repos/tasks.ts';
import type { EventDomain } from '../../repos/events.ts';
import type { ProjectDomain, SpaceDomain } from '../../repos/spaces.ts';
import type { NotificationDomain } from '../../repos/reminders.ts';

const HORIZON_DAYS = 14;

/** Fields the reminder rule chain reads from an item (task or event). */
export interface RuleItem {
  remindersMode: 'inherit' | 'custom' | 'none';
  reminders: ReminderRule[];
  spaceId: string;
  projectId: string | null;
}

export interface RuleResolver {
  settings(): Promise<UserSettings>;
  rules(item: TaskDomain | EventDomain): Promise<ReminderRule[]>;
}

/** Per-user cache of settings/project/space so batch work doesn't re-read them per item. */
export function createRuleResolver(ctx: ServiceCtx): RuleResolver {
  let settingsPromise: Promise<UserSettings> | null = null;
  const projects = new Map<string, ProjectDomain | null>();
  const spaces = new Map<string, SpaceDomain | null>();
  return {
    settings: () => (settingsPromise ??= ctx.repos.settings.get()),
    async rules(item) {
      const settings = await this.settings();
      let project: ProjectDomain | null | undefined;
      if (item.projectId != null) {
        project = projects.has(item.projectId)
          ? projects.get(item.projectId) ?? null
          : await ctx.repos.spaces.projects().find(item.projectId);
        projects.set(item.projectId, project);
      }
      let space: SpaceDomain | null | undefined;
      if (spaces.has(item.spaceId)) space = spaces.get(item.spaceId) ?? null;
      else {
        space = await ctx.repos.spaces.find(item.spaceId);
        spaces.set(item.spaceId, space);
      }
      return effectiveRules(item, project, space ?? undefined, { defaultReminders: settings.defaultReminders });
    },
  };
}

function settingsLike(s: UserSettings): ReminderSettingsLike {
  return { quietNight: s.quietNight, dayBoundaries: s.dayBoundaries };
}

function taskItemLike(t: TaskDomain): ReminderItemLike {
  return {
    startAt: t.startAt,
    startDate: null,
    deadlineAt: t.deadlineAt,
    deadlineAllDay: t.deadlineAllDay,
    endAt: t.endAt,
  };
}

/** Base start/end instants of an event (floating resolved in the viewer tz). */
function eventBaseInstants(event: EventDomain, tz: string): { start: number | null; end: number | null } {
  if (event.allDay) return { start: null, end: null };
  if (!event.floating) return { start: event.startAt, end: event.endAt };
  return {
    start: event.startLocal != null ? resolveLocalDateTime(event.startLocal, tz) : null,
    end: event.endLocal != null ? resolveLocalDateTime(event.endLocal, tz) : null,
  };
}

/** ReminderItemLike for one occurrence of `event` (date, or the base row for non-recurring). */
function eventItemLike(event: EventDomain, tz: string, occurrenceDate: string | null): ReminderItemLike {
  if (event.allDay) {
    return { startAt: null, startDate: occurrenceDate ?? event.startDate, deadlineAt: null, deadlineAllDay: false, endAt: null };
  }
  const base = eventBaseInstants(event, tz);
  if (occurrenceDate == null) {
    return { startAt: base.start, startDate: null, deadlineAt: null, deadlineAllDay: false, endAt: base.end };
  }
  if (base.start == null) return { startAt: null, startDate: null, deadlineAt: null, deadlineAllDay: false, endAt: null };
  const occTz = event.floating ? tz : event.tz;
  const start = toInstant(occurrenceDate, toLocal(base.start, occTz).time, occTz);
  return {
    startAt: start,
    startDate: null,
    deadlineAt: null,
    deadlineAllDay: false,
    endAt: base.end != null ? start + (base.end - base.start) : null,
  };
}

interface Candidate {
  occurrenceKey: string | null;
  item: ReminderItemLike;
}

function taskCandidates(task: TaskDomain): Candidate[] {
  return [{ occurrenceKey: task.occurrenceDate ?? null, item: taskItemLike(task) }];
}

async function eventCandidates(ctx: ServiceCtx, event: EventDomain, tz: string, weekStart: Weekday): Promise<Candidate[]> {
  if (event.recurrence == null) {
    return [{ occurrenceKey: null, item: eventItemLike(event, tz, null) }];
  }
  const from = toLocal(ctx.clock.now(), tz).date;
  const to = addDays(from, HORIZON_DAYS);
  const dates = expandDates(event.recurrence, from, to, weekStart);
  return dates.map((d) => ({ occurrenceKey: d.date, item: eventItemLike(event, tz, d.date) }));
}

async function insertInstances(
  ctx: ServiceCtx,
  resolver: RuleResolver,
  kind: 'task' | 'event',
  itemId: string,
  candidates: Candidate[],
  rules: ReminderRule[],
): Promise<void> {
  const settings = await resolver.settings();
  const tz = settings.timezone;
  const s = settingsLike(settings);
  const now = ctx.clock.now();
  const inserts: Parameters<typeof ctx.repos.reminderInstances.insertMany>[0] = [];
  for (const cand of candidates) {
    for (const rule of rules) {
      const raw = fireTimes(cand.item, rule, s, tz);
      if (raw == null) continue;
      const fire = applyQuietNight(raw, rule, s, tz);
      // Never re-create alerts for moments already passed (keeps hourly extend idempotent).
      if (fire < now) continue;
      inserts.push({
        itemKind: kind,
        itemId,
        occurrenceKey: cand.occurrenceKey,
        ruleId: rule.id,
        fireAt: fire,
        originalFireAt: raw,
        nightDelayed: fire !== raw,
      });
    }
  }
  if (inserts.length > 0) await ctx.repos.reminderInstances.insertMany(inserts);
}

async function recomputeOne(ctx: ServiceCtx, resolver: RuleResolver, ref: ReminderItemRef): Promise<void> {
  const repo = ctx.repos.reminderInstances;
  await repo.cancelPendingForItem(ref.kind, ref.id);
  if (ref.kind === 'task') {
    const task = await ctx.repos.tasks.find(ref.id);
    if (!task || task.status === 'done' || task.status === 'skipped') return;
    const rules = await resolver.rules(task);
    if (rules.length === 0) return;
    await insertInstances(ctx, resolver, 'task', task.id, taskCandidates(task), rules);
    return;
  }
  const event = await ctx.repos.events.find(ref.id);
  if (!event) return;
  const rules = await resolver.rules(event);
  if (rules.length === 0) return;
  const settings = await resolver.settings();
  const candidates = await eventCandidates(ctx, event, settings.timezone, settings.resolvedLocale.weekStart ?? 1);
  await insertInstances(ctx, resolver, 'event', event.id, candidates, rules);
}

/** Delete the item's pending instances, then re-derive them from the item's current rules. */
export async function recomputeFor(ctx: ServiceCtx, ref: ReminderItemRef): Promise<void> {
  await recomputeMany(ctx, [ref]);
}

/** Batch variant sharing one settings/project/space cache across items. */
export async function recomputeMany(ctx: ServiceCtx, refs: ReminderItemRef[]): Promise<void> {
  const resolver = createRuleResolver(ctx);
  for (const ref of refs) {
    await recomputeOne(ctx, resolver, ref);
  }
}

/** Cancel the item's pending instances (item is done/skipped/deleted). */
export async function cancelFor(ctx: ServiceCtx, ref: ReminderItemRef): Promise<void> {
  await ctx.repos.reminderInstances.cancelPendingForItem(ref.kind, ref.id);
}

async function hasPendingSnooze(ctx: ServiceCtx, ref: ReminderItemRef): Promise<boolean> {
  const instances = await ctx.repos.reminderInstances.listForItem(ref.kind, ref.id);
  return instances.some((i) => i.status === 'pending' && i.snoozed);
}

/**
 * Re-derive pending instances for every item the user owns (settings
 * timezone/quiet-night/default-reminders changes; the hourly `reminders.extend`
 * job). Items carrying a user snooze are left untouched so deferred fires
 * survive the recompute (the horizon resumes once the snooze fires).
 */
export async function extendHorizons(ctx: ServiceCtx): Promise<void> {
  const [tasks, events] = await Promise.all([ctx.repos.tasks.list(), ctx.repos.events.list()]);
  const refs: ReminderItemRef[] = [
    ...tasks.map((t) => ({ kind: 'task' as const, id: t.id })),
    ...events.map((e) => ({ kind: 'event' as const, id: e.id })),
  ];
  const fresh: ReminderItemRef[] = [];
  for (const ref of refs) {
    if (!(await hasPendingSnooze(ctx, ref))) fresh.push(ref);
  }
  await recomputeMany(ctx, fresh);
}

/** Snooze target for a notification: preset (10m/1h/tomorrow) or an absolute instant. */
export type SnoozeTarget = { preset: '10m' | '1h' | 'tomorrow' } | { until: number };

/**
 * Create a snoozed pending instance for the item behind `notificationId`,
 * mark the notification read, and return the refreshed notification (null if
 * the notification does not exist).
 */
export async function snoozeNotification(
  ctx: ServiceCtx,
  notificationId: string,
  target: SnoozeTarget,
): Promise<NotificationDomain | null> {
  const notifRepo = ctx.repos.notifications;
  const notification = await notifRepo.find(notificationId);
  if (!notification) return null;

  const settings = await ctx.repos.settings.get();
  const now = ctx.clock.now();
  const fireAt = 'preset' in target ? snoozeUntil(target.preset, now, settingsLike(settings), settings.timezone) : target.until;

  // Reuse the fired instance's rule_id so dispatch re-resolves the same channels.
  const ruleId = await underlyingRuleId(ctx, notification);
  if (notification.itemKind != null) {
    const repo = ctx.repos.reminderInstances;
    const existing = await repo.listForItem(notification.itemKind, notification.itemId ?? '');
    for (const i of existing) {
      if (i.status === 'pending' && i.occurrenceKey === notification.occurrenceKey && i.ruleId === ruleId) {
        await repo.cancel(i.id);
      }
    }
    await repo.insert({
      itemKind: notification.itemKind,
      itemId: notification.itemId ?? '',
      occurrenceKey: notification.occurrenceKey,
      ruleId,
      fireAt,
      originalFireAt: fireAt,
      snoozed: true,
    });
  }
  await notifRepo.markRead(notificationId, now);
  return notifRepo.find(notificationId);
}

async function underlyingRuleId(
  ctx: ServiceCtx,
  notification: { itemKind: 'task' | 'event' | null; itemId: string | null; occurrenceKey: string | null },
): Promise<string> {
  if (notification.itemKind == null) return 'snooze';
  const instances = await ctx.repos.reminderInstances.listForItem(notification.itemKind, notification.itemId ?? '');
  const match = instances
    .filter((i) => i.occurrenceKey === notification.occurrenceKey && i.status !== 'pending')
    .sort((a, b) => (b.sentAt ?? 0) - (a.sentAt ?? 0))[0];
  return match?.ruleId ?? notification.occurrenceKey ?? 'snooze';
}
