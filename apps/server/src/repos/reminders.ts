import {
  ChannelKindSchema,
  NotificationKindSchema,
  ReminderStatusSchema,
  type ChannelKind,
  type NotificationKind,
  type ReminderStatus,
} from '@prime/contracts';
import type { InsertObject, Selectable } from 'kysely';
import type {
  Database,
  NotificationChannelsTable,
  NotificationsTable,
  ReminderInstancesTable,
} from '../db/schema.ts';
import { bi, newRowId, nowMs, type ScopedCtx } from './mappers.ts';

export interface ReminderInstanceDomain {
  id: string;
  itemKind: 'task' | 'event';
  itemId: string;
  occurrenceKey: string | null;
  ruleId: string;
  fireAt: number;
  originalFireAt: number;
  status: ReminderStatus;
  snoozed: boolean;
  nightDelayed: boolean;
  sentAt: number | null;
  createdAt: number;
}

export interface ReminderInstanceInsert {
  itemKind: 'task' | 'event';
  itemId: string;
  occurrenceKey?: string | null;
  ruleId: string;
  fireAt: number;
  originalFireAt?: number;
  status?: ReminderStatus;
  snoozed?: boolean;
  nightDelayed?: boolean;
}

export interface ReminderInstancesRepo {
  listForItem(itemKind: 'task' | 'event', itemId: string): Promise<ReminderInstanceDomain[]>;
  listPending(): Promise<ReminderInstanceDomain[]>;
  /** Future reminder rows with fire_at in [from, to) (upcoming panel). */
  listByFireRange(from: number, to: number): Promise<ReminderInstanceDomain[]>;
  find(id: string): Promise<ReminderInstanceDomain | null>;
  insert(instance: ReminderInstanceInsert): Promise<ReminderInstanceDomain>;
  insertMany(instances: ReminderInstanceInsert[]): Promise<void>;
  cancelPendingForItem(itemKind: 'task' | 'event', itemId: string): Promise<void>;
  markSent(id: string, at: number): Promise<void>;
  cancel(id: string): Promise<void>;
}

function reminderRow(r: Selectable<ReminderInstancesTable>): ReminderInstanceDomain {
  return {
    id: r.id,
    itemKind: r.item_kind,
    itemId: r.item_id,
    occurrenceKey: r.occurrence_key,
    ruleId: r.rule_id,
    fireAt: r.fire_at,
    originalFireAt: r.original_fire_at,
    status: ReminderStatusSchema.parse(r.status),
    snoozed: r.snoozed === 1,
    nightDelayed: r.night_delayed === 1,
    sentAt: r.sent_at,
    createdAt: r.created_at,
  };
}

function reminderValues(
  data: ReminderInstanceInsert,
  userId: string,
): InsertObject<Database, 'reminder_instances'> {
  return {
    id: newRowId(),
    user_id: userId,
    item_kind: data.itemKind,
    item_id: data.itemId,
    occurrence_key: data.occurrenceKey ?? null,
    rule_id: data.ruleId,
    fire_at: data.fireAt,
    original_fire_at: data.originalFireAt ?? data.fireAt,
    status: data.status ?? 'pending',
    snoozed: data.snoozed === undefined ? 0 : bi(data.snoozed),
    night_delayed: data.nightDelayed === undefined ? 0 : bi(data.nightDelayed),
    sent_at: null,
    created_at: nowMs(),
  };
}

export interface ChannelDomain {
  id: string;
  kind: ChannelKind;
  name: string;
  /** AES-GCM-encrypted config blob — decrypted by the notify service. */
  config: string;
  enabled: boolean;
  lastTestAt: number | null;
  lastError: string | null;
  createdAt: number;
  updatedAt: number;
  version: number;
  deletedAt: number | null;
}

export interface ChannelInsert {
  kind: ChannelKind;
  name: string;
  config: string;
  enabled?: boolean;
}

export interface ChannelPatch {
  name?: string;
  config?: string;
  enabled?: boolean;
  lastTestAt?: number | null;
  lastError?: string | null;
}

export interface NotificationChannelRepo {
  find(id: string): Promise<ChannelDomain | null>;
  list(): Promise<ChannelDomain[]>;
  insert(channel: ChannelInsert): Promise<ChannelDomain>;
  update(id: string, patch: ChannelPatch): Promise<ChannelDomain | null>;
  softDelete(id: string): Promise<void>;
}

function channelRow(r: Selectable<NotificationChannelsTable>): ChannelDomain {
  return {
    id: r.id,
    kind: ChannelKindSchema.parse(r.kind),
    name: r.name,
    config: r.config,
    enabled: r.enabled === 1,
    lastTestAt: r.last_test_at,
    lastError: r.last_error,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    version: r.version,
    deletedAt: r.deleted_at,
  };
}

export interface NotificationDomain {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  itemKind: 'task' | 'event' | null;
  itemId: string | null;
  occurrenceKey: string | null;
  createdAt: number;
  readAt: number | null;
}

export interface NotificationInsert {
  kind: NotificationKind;
  title: string;
  body: string;
  itemKind?: 'task' | 'event' | null;
  itemId?: string | null;
  occurrenceKey?: string | null;
}

export interface NotificationCursor {
  /** createdAt of the last returned row — strict-less paging on (created_at, id). */
  createdAt: number;
  id: string;
}

export interface NotificationsRepo {
  list(limit?: number): Promise<NotificationDomain[]>;
  /** Cursor page, ordered (created_at desc, id desc); returns up to limit+1 rows. */
  listPage(cursor: NotificationCursor | null, limit: number): Promise<NotificationDomain[]>;
  find(id: string): Promise<NotificationDomain | null>;
  insert(notification: NotificationInsert): Promise<NotificationDomain>;
  markRead(id: string, at: number): Promise<void>;
  markAllRead(at: number): Promise<void>;
  /** Delete rows created before `before` (cleanup job). */
  purge(before: number): Promise<void>;
}

function notificationRow(r: Selectable<NotificationsTable>): NotificationDomain {
  return {
    id: r.id,
    kind: NotificationKindSchema.parse(r.kind),
    title: r.title,
    body: r.body,
    itemKind: r.item_kind,
    itemId: r.item_id,
    occurrenceKey: r.occurrence_key,
    createdAt: r.created_at,
    readAt: r.read_at,
  };
}

export function reminderInstancesRepo(ctx: ScopedCtx): ReminderInstancesRepo {
  const { db, userId } = ctx;
  return {
    listForItem: async (itemKind, itemId) => {
      const rows = await db
        .selectFrom('reminder_instances')
        .selectAll()
        .where('user_id', '=', userId)
        .where('item_kind', '=', itemKind)
        .where('item_id', '=', itemId)
        .orderBy('fire_at', 'asc')
        .execute();
      return rows.map(reminderRow);
    },
    listPending: async () => {
      const rows = await db
        .selectFrom('reminder_instances')
        .selectAll()
        .where('user_id', '=', userId)
        .where('status', '=', 'pending')
        .orderBy('fire_at', 'asc')
        .execute();
      return rows.map(reminderRow);
    },
    listByFireRange: async (from, to) => {
      const rows = await db
        .selectFrom('reminder_instances')
        .selectAll()
        .where('user_id', '=', userId)
        .where('status', '=', 'pending')
        .where('fire_at', '>=', from)
        .where('fire_at', '<', to)
        .orderBy('fire_at', 'asc')
        .execute();
      return rows.map(reminderRow);
    },
    find: async (id) => {
      const r = await db
        .selectFrom('reminder_instances')
        .selectAll()
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .executeTakeFirst();
      return r ? reminderRow(r) : null;
    },
    insert: async (instance) => {
      const row = await db
        .insertInto('reminder_instances')
        .values(reminderValues(instance, userId))
        .returningAll()
        .executeTakeFirst();
      if (!row) throw new Error('insert reminder instance failed');
      return reminderRow(row);
    },
    insertMany: async (instances) => {
      if (instances.length === 0) return;
      await db
        .insertInto('reminder_instances')
        .values(instances.map((i) => reminderValues(i, userId)))
        .execute();
    },
    cancelPendingForItem: async (itemKind, itemId) => {
      await db
        .updateTable('reminder_instances')
        .set({ status: 'cancelled' })
        .where('user_id', '=', userId)
        .where('item_kind', '=', itemKind)
        .where('item_id', '=', itemId)
        .where('status', '=', 'pending')
        .execute();
    },
    markSent: async (id, at) => {
      await db
        .updateTable('reminder_instances')
        .set({ status: 'sent', sent_at: at })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .execute();
    },
    cancel: async (id) => {
      await db
        .updateTable('reminder_instances')
        .set({ status: 'cancelled' })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .execute();
    },
  };
}

export function notificationChannelsRepo(ctx: ScopedCtx): NotificationChannelRepo {
  const { db, userId } = ctx;
  return {
    find: async (id) => {
      const r = await db
        .selectFrom('notification_channels')
        .selectAll()
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      return r ? channelRow(r) : null;
    },
    list: async () => {
      const rows = await db
        .selectFrom('notification_channels')
        .selectAll()
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .orderBy('created_at', 'asc')
        .execute();
      return rows.map(channelRow);
    },
    insert: async (channel) => {
      const row = await db
        .insertInto('notification_channels')
        .values({
          id: newRowId(),
          user_id: userId,
          kind: ChannelKindSchema.parse(channel.kind),
          name: channel.name,
          config: channel.config,
          enabled: channel.enabled === undefined ? 1 : bi(channel.enabled),
          last_test_at: null,
          last_error: null,
          created_at: nowMs(),
          updated_at: nowMs(),
          deleted_at: null,
        })
        .returningAll()
        .executeTakeFirst();
      if (!row) throw new Error('insert channel failed');
      return channelRow(row);
    },
    update: async (id, patch) => {
      const set: Record<string, unknown> = { updated_at: nowMs() };
      if (patch.name !== undefined) set.name = patch.name;
      if (patch.config !== undefined) set.config = patch.config;
      if (patch.enabled !== undefined) set.enabled = bi(patch.enabled);
      if (patch.lastTestAt !== undefined) set.last_test_at = patch.lastTestAt;
      if (patch.lastError !== undefined) set.last_error = patch.lastError;
      const row = await db
        .updateTable('notification_channels')
        .set({ ...set, version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirst();
      return row ? channelRow(row) : null;
    },
    softDelete: async (id) => {
      await db
        .updateTable('notification_channels')
        .set({ deleted_at: nowMs(), updated_at: nowMs(), version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .execute();
    },
  };
}

export function notificationsRepo(ctx: ScopedCtx): NotificationsRepo {
  const { db, userId } = ctx;
  return {
    list: async (limit = 50) => {
      const rows = await db
        .selectFrom('notifications')
        .selectAll()
        .where('user_id', '=', userId)
        .orderBy('created_at', 'desc')
        .limit(limit)
        .execute();
      return rows.map(notificationRow);
    },
    listPage: async (cursor, limit) => {
      let q = db.selectFrom('notifications').selectAll().where('user_id', '=', userId);
      if (cursor) {
        q = q.where((eb) =>
          eb.or([
            eb('created_at', '<', cursor.createdAt),
            eb.and([eb('created_at', '=', cursor.createdAt), eb('id', '<', cursor.id)]),
          ]),
        );
      }
      const rows = await q
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .limit(limit + 1)
        .execute();
      return rows.map(notificationRow);
    },
    find: async (id) => {
      const r = await db
        .selectFrom('notifications')
        .selectAll()
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .executeTakeFirst();
      return r ? notificationRow(r) : null;
    },
    insert: async (notification) => {
      const row = await db
        .insertInto('notifications')
        .values({
          id: newRowId(),
          user_id: userId,
          kind: NotificationKindSchema.parse(notification.kind),
          title: notification.title,
          body: notification.body,
          item_kind: notification.itemKind ?? null,
          item_id: notification.itemId ?? null,
          occurrence_key: notification.occurrenceKey ?? null,
          created_at: nowMs(),
          read_at: null,
        })
        .returningAll()
        .executeTakeFirst();
      if (!row) throw new Error('insert notification failed');
      return notificationRow(row);
    },
    markRead: async (id, at) => {
      await db
        .updateTable('notifications')
        .set({ read_at: at })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .execute();
    },
    markAllRead: async (at) => {
      await db
        .updateTable('notifications')
        .set({ read_at: at })
        .where('user_id', '=', userId)
        .where('read_at', 'is', null)
        .execute();
    },
    purge: async (before) => {
      await db
        .deleteFrom('notifications')
        .where('user_id', '=', userId)
        .where('created_at', '<', before)
        .execute();
    },
  };
}