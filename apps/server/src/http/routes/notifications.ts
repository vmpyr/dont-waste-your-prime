import type { Hono } from 'hono';
import {
  listNotifications as listNotificationsEp,
  readAllNotifications as readAllNotificationsEp,
  readNotification as readNotificationEp,
  snoozeNotification as snoozeNotificationEp,
  ApiError,
} from '@prime/contracts';
import { snoozeNotification, type SnoozeTarget } from '../../services/reminders/compute.ts';
import type { NotificationCursor, NotificationDomain } from '../../repos/reminders.ts';
import type { Deps } from '../../services/context.ts';
import { registerEndpoint } from '../registerEndpoint.ts';

function encodeCursor(n: NotificationDomain): string {
  return Buffer.from(`${n.createdAt}:${n.id}`).toString('base64url');
}

function decodeCursor(raw: string): NotificationCursor | null {
  try {
    const text = Buffer.from(raw, 'base64url').toString('utf8');
    const sep = text.indexOf(':');
    if (sep < 0) return null;
    const at = Number(text.slice(0, sep));
    const id = text.slice(sep + 1);
    if (!Number.isFinite(at) || !id) return null;
    return { createdAt: at, id };
  } catch {
    return null;
  }
}

export function registerNotifications(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, listNotificationsEp, async (ctx, _c, input) => {
    const cursor = input.query.cursor != null ? decodeCursor(input.query.cursor) : null;
    const rows = await ctx.repos.notifications.listPage(cursor, input.query.limit);
    const items = rows.slice(0, input.query.limit);
    const last = items[items.length - 1];
    const nextCursor = rows.length > items.length && last != null ? encodeCursor(last) : null;
    return { items, nextCursor };
  });

  registerEndpoint(
    api,
    deps,
    readAllNotificationsEp,
    async (ctx) => {
      await ctx.repos.notifications.markAllRead(ctx.clock.now());
      return { ok: true as const };
    },
    { invalidate: ['notifications'] },
  );

  registerEndpoint(
    api,
    deps,
    readNotificationEp,
    async (ctx, _c, input) => {
      const notification = await ctx.repos.notifications.find(input.params.id);
      if (!notification) throw new ApiError('not_found', 'Notification not found');
      await ctx.repos.notifications.markRead(notification.id, ctx.clock.now());
      const updated = await ctx.repos.notifications.find(notification.id);
      return updated ?? notification;
    },
    { invalidate: ['notifications'] },
  );

  registerEndpoint(
    api,
    deps,
    snoozeNotificationEp,
    async (ctx, _c, input) => {
      const target: SnoozeTarget =
        input.body.preset != null ? { preset: input.body.preset } : { until: input.body.until as number };
      const notification = await snoozeNotification(ctx, input.params.id, target);
      if (!notification) throw new ApiError('not_found', 'Notification not found');
      return notification;
    },
    { invalidate: ['notifications', 'upcoming'] },
  );
}
