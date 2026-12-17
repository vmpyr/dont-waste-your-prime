import type { ReminderRule } from '@prime/contracts';
import { formatDuration } from '@prime/core';
import { makeServiceCtx, type Deps } from '../services/context.ts';
import { createRuleResolver, type RuleResolver } from '../services/reminders/compute.ts';
import { issueActionToken } from '../services/notify/actions.ts';
import { deliverMessage, makeTransports, resolveRuleChannels, type ChannelTransport, type OutboundMessage } from '../services/notify/deliver.ts';
import type { ChannelKind } from '@prime/contracts';
import type { DueReminder } from '../repos/system.ts';
import { repos, systemRepos } from '../repos/index.ts';
/** Human body for a rule's reminder (title stays the item title). */
export function reminderBody(rule: ReminderRule): string {
  if (rule.offsetMin != null) {
    const anchor = rule.anchor === 'start' ? 'Starts' : 'Due';
    return rule.offsetMin === 0 ? `${anchor} now` : `${anchor} in ${formatDuration(rule.offsetMin)}`;
  }
  return rule.daysBefore === 0 ? `Reminder today at ${rule.at}` : `Reminder ${rule.daysBefore}d before at ${rule.at}`;
}

/**
 * `reminders.dispatch` — due pending instances (batch 100): cancel when the
 * item is done/skipped/deleted (or an event occurrence is cancelled), else
 * persist one notification, deliver to the rule's channels, mark sent, and
 * publish the SSE `notification` event.
 */
export async function remindersDispatch(
  deps: Deps,
  transports?: Record<ChannelKind, ChannelTransport>,
): Promise<void> {
  const tr = transports ?? makeTransports({ db: deps.db, keys: deps.keys, publicUrl: deps.config.publicUrl, notifyAllowPrivate: deps.config.notifyAllowPrivate });
  const now = deps.clock.now();
  const due = await systemRepos(deps.db).dueReminders(now, 100);
  if (due.length === 0) return;

  const byUser = new Map<string, DueReminder[]>();
  for (const d of due) {
    const rows = byUser.get(d.userId) ?? [];
    rows.push(d);
    byUser.set(d.userId, rows);
  }
  for (const [userId, rows] of byUser) {
    const ctx = makeServiceCtx(deps, userId);
    const resolver = createRuleResolver(ctx);
    for (const row of rows) {
      try {
        await dispatchOne(deps, ctx, resolver, tr, row, now);
      } catch (err) {
        ctx.logger.warn({ err, instanceId: row.id }, 'reminder dispatch failed');
      }
    }
  }
}

async function dispatchOne(
  deps: Deps,
  ctx: ReturnType<typeof makeServiceCtx>,
  resolver: RuleResolver,
  transports: Record<ChannelKind, ChannelTransport>,
  due: DueReminder,
  now: number,
): Promise<void> {
  const repo = ctx.repos.reminderInstances;
  if (due.itemKind === 'task') {
    const task = await ctx.repos.tasks.find(due.itemId);
    if (!task || task.status === 'done' || task.status === 'skipped') {
      await repo.cancel(due.id);
      return;
    }
    const rules = await resolver.rules(task);
    const rule = rules.find((r) => r.id === due.ruleId) ?? null;
    await fire(ctx, deps, transports, due, rule, task.title, now);
    return;
  }
  const event = await ctx.repos.events.find(due.itemId);
  if (!event) {
    await repo.cancel(due.id);
    return;
  }
  if (due.occurrenceKey != null) {
    const override = await ctx.repos.events.overrides().find(due.itemId, due.occurrenceKey);
    if (override?.cancelled) {
      await repo.cancel(due.id);
      return;
    }
  }
  const rules = await resolver.rules(event);
  const rule = rules.find((r) => r.id === due.ruleId) ?? null;
  await fire(ctx, deps, transports, due, rule, event.title, now);
}

async function fire(
  ctx: ReturnType<typeof makeServiceCtx>,
  deps: Deps,
  transports: Record<ChannelKind, ChannelTransport>,
  due: DueReminder,
  rule: ReminderRule | null,
  title: string,
  now: number,
): Promise<void> {
  const notification = await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    const n = await r.notifications.insert({
      kind: 'reminder',
      title,
      body: rule ? reminderBody(rule) : 'Reminder',
      itemKind: due.itemKind,
      itemId: due.itemId,
      occurrenceKey: due.occurrenceKey,
    });
    await r.reminderInstances.markSent(due.id, now);
    return n;
  });

  ctx.bus.publish(ctx.userId, { type: 'notification', notification });

  const url = `${deps.config.publicUrl}/calendar?item=${due.itemKind}:${due.itemId}${due.occurrenceKey ? `@${due.occurrenceKey}` : ''}`;
  const message: OutboundMessage = {
    nid: notification.id,
    title: notification.title,
    body: notification.body,
    url,
    completeUrl: `${url}&complete=1`,
    snoozeToken: issueActionToken(deps.keys, ctx.userId, notification.id, 'snooze_10m', now),
    startTimerToken: due.itemKind === 'task' ? issueActionToken(deps.keys, ctx.userId, notification.id, 'start_timer', now) : null,
  };
  const channels = await resolveRuleChannels(ctx, rule?.channels ?? 'all');
  await deliverMessage(ctx, transports, channels, message);
}
