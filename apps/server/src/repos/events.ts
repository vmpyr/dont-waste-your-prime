import {
  EventOverridePatchSchema,
  RecurrenceRuleSchema,
  ReminderRuleSchema,
  type EventOverridePatch,
  type RecurrenceRule,
  type ReminderRule,
} from '@prime/contracts';
import { sql, type InsertObject, type Selectable } from 'kysely';
import type { Database, EventsTable, EventOverridesTable } from '../db/schema.ts';
import { escapeLike } from '../db/dialect.ts';
import { bi, newRowId, nowMs, parseJson, parseJsonLenient, serializeJson, type ScopedCtx } from './mappers.ts';

export interface EventDomain {
  id: string;
  spaceId: string;
  projectId: string | null;
  title: string;
  notesMd: string;
  allDay: boolean;
  floating: boolean;
  busy: boolean;
  tz: string;
  startAt: number | null;
  endAt: number | null;
  startLocal: string | null;
  endLocal: string | null;
  startDate: string | null;
  endDate: string | null;
  recurrence: RecurrenceRule | null;
  sinceYear: number | null;
  sinceLabel: 'turns' | 'anniversary' | null;
  remindersMode: 'inherit' | 'custom' | 'none';
  reminders: ReminderRule[];
  icsUid: string | null;
  seriesParentId: string | null;
  createdAt: number;
  updatedAt: number;
  version: number;
  deletedAt: number | null;
}

export interface EventInsert {
  /** Client-generated id (creates are offline-safe). */
  id?: string;
  spaceId: string;
  projectId?: string | null;
  title: string;
  notesMd?: string;
  allDay: boolean;
  floating: boolean;
  busy: boolean;
  tz: string;
  startAt?: number | null;
  endAt?: number | null;
  startLocal?: string | null;
  endLocal?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  recurrence?: RecurrenceRule | null;
  sinceYear?: number | null;
  sinceLabel?: 'turns' | 'anniversary' | null;
  remindersMode?: 'inherit' | 'custom' | 'none';
  reminders?: ReminderRule[];
  icsUid?: string | null;
  seriesParentId?: string | null;
}

export type EventPatch = Partial<EventInsert>;

export interface EventOverrideDomain {
  id: string;
  eventId: string;
  occurrenceKey: string;
  cancelled: boolean;
  patch: EventOverridePatch;
  createdAt: number;
  updatedAt: number;
  version: number;
  deletedAt: number | null;
}

export interface EventOverrideInsert {
  eventId: string;
  occurrenceKey: string;
  cancelled?: boolean;
  patch?: EventOverridePatch;
}

export interface EventOverridePatchUpdate {
  cancelled?: boolean;
  patch?: EventOverridePatch;
}

export interface EventsRepo {
  find(id: string): Promise<EventDomain | null>;
  /** Find including soft-deleted rows (event restore). */
  findAny(id: string): Promise<EventDomain | null>;
  list(): Promise<EventDomain[]>;
  listByIds(ids: string[]): Promise<EventDomain[]>;
  /** Direct children of a split series (series_parent_id = id), non-deleted. */
  listBySeriesParent(parentId: string): Promise<EventDomain[]>;
  /** All children including soft-deleted (series restore). */
  listAnyBySeriesParent(parentId: string): Promise<EventDomain[]>;
  /** Case-insensitive title search for the palette (max 20). */
  searchByTitle(q: string, limit: number): Promise<EventDomain[]>;
  insert(data: EventInsert): Promise<EventDomain>;
  update(id: string, patch: EventPatch): Promise<EventDomain | null>;
  softDelete(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  overrides(): EventOverridesRepo;
}

export interface EventOverridesRepo {
  find(eventId: string, occurrenceKey: string): Promise<EventOverrideDomain | null>;
  listForEvent(eventId: string): Promise<EventOverrideDomain[]>;
  /** Overrides with key >= a date (moved to a split new series). */
  listForEventFrom(eventId: string, from: string): Promise<EventOverrideDomain[]>;
  upsert(data: EventOverrideInsert): Promise<EventOverrideDomain>;
  update(
    eventId: string,
    occurrenceKey: string,
    patch: EventOverridePatchUpdate,
  ): Promise<EventOverrideDomain | null>;
  delete(eventId: string, occurrenceKey: string): Promise<void>;
}

function eventRow(r: Selectable<EventsTable>): EventDomain {
  return {
    id: r.id,
    spaceId: r.space_id,
    projectId: r.project_id,
    title: r.title,
    notesMd: r.notes_md,
    allDay: r.all_day === 1,
    floating: r.floating === 1,
    busy: r.busy === 1,
    tz: r.tz,
    startAt: r.start_at,
    endAt: r.end_at,
    startLocal: r.start_local,
    endLocal: r.end_local,
    startDate: r.start_date,
    endDate: r.end_date,
    recurrence: r.recurrence
      ? parseJsonLenient(r.recurrence, RecurrenceRuleSchema, `event:${r.id}`)
      : null,
    sinceYear: r.since_year,
    sinceLabel: r.since_label,
    remindersMode: r.reminders_mode,
    reminders: parseJson(r.reminders, ReminderRuleSchema.array()),
    icsUid: r.ics_uid,
    seriesParentId: r.series_parent_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    version: r.version,
    deletedAt: r.deleted_at,
  };
}

function overrideRow(r: Selectable<EventOverridesTable>): EventOverrideDomain {
  return {
    id: r.id,
    eventId: r.event_id,
    occurrenceKey: r.occurrence_key,
    cancelled: r.cancelled === 1,
    patch: parseJson(r.patch, EventOverridePatchSchema),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    version: r.version,
    deletedAt: r.deleted_at,
  };
}

function eventValues(data: EventInsert, userId: string): InsertObject<Database, 'events'> {
  return {
    id: data.id ?? newRowId(),
    user_id: userId,
    space_id: data.spaceId,
    project_id: data.projectId ?? null,
    title: data.title,
    notes_md: data.notesMd ?? '',
    all_day: bi(data.allDay),
    floating: bi(data.floating),
    busy: bi(data.busy),
    tz: data.tz,
    start_at: data.startAt ?? null,
    end_at: data.endAt ?? null,
    start_local: data.startLocal ?? null,
    end_local: data.endLocal ?? null,
    start_date: data.startDate ?? null,
    end_date: data.endDate ?? null,
    recurrence: data.recurrence ? serializeJson(data.recurrence) : null,
    since_year: data.sinceYear ?? null,
    since_label: data.sinceLabel ?? null,
    reminders_mode: data.remindersMode ?? 'inherit',
    reminders: serializeJson(data.reminders ?? []),
    ics_uid: data.icsUid ?? null,
    series_parent_id: data.seriesParentId ?? null,
    created_at: nowMs(),
    updated_at: nowMs(),
    deleted_at: null,
  };
}

function eventPatchValues(patch: EventPatch): Record<string, unknown> {
  const set: Record<string, unknown> = { updated_at: nowMs() };
  if (patch.spaceId !== undefined) set.space_id = patch.spaceId;
  if (patch.projectId !== undefined) set.project_id = patch.projectId;
  if (patch.title !== undefined) set.title = patch.title;
  if (patch.notesMd !== undefined) set.notes_md = patch.notesMd;
  if (patch.allDay !== undefined) set.all_day = bi(patch.allDay);
  if (patch.floating !== undefined) set.floating = bi(patch.floating);
  if (patch.busy !== undefined) set.busy = bi(patch.busy);
  if (patch.tz !== undefined) set.tz = patch.tz;
  if (patch.startAt !== undefined) set.start_at = patch.startAt;
  if (patch.endAt !== undefined) set.end_at = patch.endAt;
  if (patch.startLocal !== undefined) set.start_local = patch.startLocal;
  if (patch.endLocal !== undefined) set.end_local = patch.endLocal;
  if (patch.startDate !== undefined) set.start_date = patch.startDate;
  if (patch.endDate !== undefined) set.end_date = patch.endDate;
  if (patch.recurrence !== undefined)
    set.recurrence = patch.recurrence ? serializeJson(patch.recurrence) : null;
  if (patch.sinceYear !== undefined) set.since_year = patch.sinceYear;
  if (patch.sinceLabel !== undefined) set.since_label = patch.sinceLabel;
  if (patch.remindersMode !== undefined) set.reminders_mode = patch.remindersMode;
  if (patch.reminders !== undefined) set.reminders = serializeJson(patch.reminders);
  if (patch.icsUid !== undefined) set.ics_uid = patch.icsUid;
  if (patch.seriesParentId !== undefined) set.series_parent_id = patch.seriesParentId;
  return set;
}

export function eventsRepo(ctx: ScopedCtx): EventsRepo {
  const { db, userId } = ctx;

  const overrides: EventOverridesRepo = {
    find: async (eventId, occurrenceKey) => {
      const r = await db
        .selectFrom('event_overrides')
        .selectAll()
        .where('user_id', '=', userId)
        .where('event_id', '=', eventId)
        .where('occurrence_key', '=', occurrenceKey)
        .executeTakeFirst();
      return r ? overrideRow(r) : null;
    },
    listForEvent: async (eventId) => {
      const rows = await db
        .selectFrom('event_overrides')
        .selectAll()
        .where('user_id', '=', userId)
        .where('event_id', '=', eventId)
        .orderBy('occurrence_key', 'asc')
        .execute();
      return rows.map(overrideRow);
    },
    listForEventFrom: async (eventId, from) => {
      const rows = await db
        .selectFrom('event_overrides')
        .selectAll()
        .where('user_id', '=', userId)
        .where('event_id', '=', eventId)
        .where('occurrence_key', '>=', from)
        .execute();
      return rows.map(overrideRow);
    },
    upsert: async (data) => {
      const existing = await db
        .selectFrom('event_overrides')
        .select('id')
        .where('user_id', '=', userId)
        .where('event_id', '=', data.eventId)
        .where('occurrence_key', '=', data.occurrenceKey)
        .executeTakeFirst();
      if (existing) {
        const row = await db
          .updateTable('event_overrides')
          .set({
            cancelled: data.cancelled === undefined ? 0 : bi(data.cancelled),
            patch: serializeJson(data.patch ?? {}),
            updated_at: nowMs(),
            version: (eb) => eb('version', '+', 1),
          })
          .where('user_id', '=', userId)
          .where('event_id', '=', data.eventId)
          .where('occurrence_key', '=', data.occurrenceKey)
          .returningAll()
          .executeTakeFirst();
        if (!row) throw new Error('update event override failed');
        return overrideRow(row);
      }
      const row = await db
        .insertInto('event_overrides')
        .values({
          id: newRowId(),
          user_id: userId,
          event_id: data.eventId,
          occurrence_key: data.occurrenceKey,
          cancelled: data.cancelled === undefined ? 0 : bi(data.cancelled),
          patch: serializeJson(data.patch ?? {}),
          created_at: nowMs(),
          updated_at: nowMs(),
          deleted_at: null,
        })
        .returningAll()
        .executeTakeFirst();
      if (!row) throw new Error('insert event override failed');
      return overrideRow(row);
    },
    update: async (eventId, occurrenceKey, patch) => {
      const set: Record<string, unknown> = { updated_at: nowMs() };
      if (patch.cancelled !== undefined) set.cancelled = bi(patch.cancelled);
      if (patch.patch !== undefined) set.patch = serializeJson(patch.patch);
      const row = await db
        .updateTable('event_overrides')
        .set({ ...set, version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('event_id', '=', eventId)
        .where('occurrence_key', '=', occurrenceKey)
        .returningAll()
        .executeTakeFirst();
      return row ? overrideRow(row) : null;
    },
    delete: async (eventId, occurrenceKey) => {
      await db
        .deleteFrom('event_overrides')
        .where('user_id', '=', userId)
        .where('event_id', '=', eventId)
        .where('occurrence_key', '=', occurrenceKey)
        .execute();
    },
  };

  return {
    find: async (id) => {
      const r = await db
        .selectFrom('events')
        .selectAll()
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      return r ? eventRow(r) : null;
    },
    findAny: async (id) => {
      const r = await db
        .selectFrom('events')
        .selectAll()
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .executeTakeFirst();
      return r ? eventRow(r) : null;
    },
    list: async () => {
      const rows = await db
        .selectFrom('events')
        .selectAll()
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .orderBy('created_at', 'desc')
        .execute();
      return rows.map(eventRow);
    },
    listByIds: async (ids) => {
      if (ids.length === 0) return [];
      const rows = await db
        .selectFrom('events')
        .selectAll()
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .where('id', 'in', ids)
        .execute();
      return rows.map(eventRow);
    },
    listBySeriesParent: async (parentId) => {
      const rows = await db
        .selectFrom('events')
        .selectAll()
        .where('user_id', '=', userId)
        .where('series_parent_id', '=', parentId)
        .where('deleted_at', 'is', null)
        .execute();
      return rows.map(eventRow);
    },
    listAnyBySeriesParent: async (parentId) => {
      const rows = await db
        .selectFrom('events')
        .selectAll()
        .where('user_id', '=', userId)
        .where('series_parent_id', '=', parentId)
        .execute();
      return rows.map(eventRow);
    },
    searchByTitle: async (q, limit) => {
      const rows = await db
        .selectFrom('events')
        .selectAll()
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .where(sql<boolean>`lower(title) like lower(${`%${escapeLike(q)}%`}) escape '\\'`)
        .orderBy('title', 'asc')
        .limit(limit)
        .execute();
      return rows.map(eventRow);
    },
    insert: async (data) => {
      const row = await db
        .insertInto('events')
        .values(eventValues(data, userId))
        .returningAll()
        .executeTakeFirst();
      if (!row) throw new Error('insert event failed');
      return eventRow(row);
    },
    update: async (id, patch) => {
      const row = await db
        .updateTable('events')
        .set({ ...eventPatchValues(patch), version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirst();
      return row ? eventRow(row) : null;
    },
    softDelete: async (id) => {
      await db
        .updateTable('events')
        .set({ deleted_at: nowMs(), updated_at: nowMs(), version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .execute();
    },
    restore: async (id) => {
      await db
        .updateTable('events')
        .set({ deleted_at: null, updated_at: nowMs(), version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .execute();
    },
    overrides: () => overrides,
  };
}
