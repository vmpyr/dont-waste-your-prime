import {
  ActivityKindSchema,
  TimeEntrySourceSchema,
  type ActivityKind,
  type TimeEntrySource,
} from '@prime/contracts';
import type { Selectable } from 'kysely';
import type { TaskActivityTable, TimeEntriesTable } from '../db/schema.ts';
import { newRowId, nowMs, type ScopedCtx } from './mappers.ts';

export interface ActivityDomain {
  id: string;
  taskId: string;
  at: number;
  kind: ActivityKind;
  data: Record<string, unknown> | null;
}

export interface ActivityInsert {
  taskId: string;
  at: number;
  kind: ActivityKind;
  data?: Record<string, unknown> | null;
}

export interface TimeEntryDomain {
  id: string;
  taskId: string;
  startAt: number;
  endAt: number | null;
  source: TimeEntrySource;
  createdAt: number;
  updatedAt: number;
  version: number;
  deletedAt: number | null;
}

export interface TimeEntryInsert {
  id?: string;
  taskId: string;
  startAt: number;
  endAt?: number | null;
  source: TimeEntrySource;
}

export interface TimeEntryPatch {
  startAt?: number;
  endAt?: number | null;
}

function activityRow(r: Selectable<TaskActivityTable>): ActivityDomain {
  return {
    id: r.id,
    taskId: r.task_id,
    at: r.at,
    kind: ActivityKindSchema.parse(r.kind),
    data: r.data ? (JSON.parse(r.data) as Record<string, unknown>) : null,
  };
}

function timeEntryRow(r: Selectable<TimeEntriesTable>): TimeEntryDomain {
  return {
    id: r.id,
    taskId: r.task_id,
    startAt: r.start_at,
    endAt: r.end_at,
    source: TimeEntrySourceSchema.parse(r.source),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    version: r.version,
    deletedAt: r.deleted_at,
  };
}

export interface ActivityRepo {
  append(entry: ActivityInsert): Promise<ActivityDomain>;
  listForTask(taskId: string): Promise<ActivityDomain[]>;
}

export interface TimeEntriesRepo {
  find(id: string): Promise<TimeEntryDomain | null>;
  listForTask(taskId: string): Promise<TimeEntryDomain[]>;
  /** The single running timer (end_at IS NULL) for the user — or null. */
  runningTimer(): Promise<TimeEntryDomain | null>;
  /** Entries overlapping [from, to): started before `to` and ended after `from` (or still open). */
  listByRange(from: number, to: number): Promise<TimeEntryDomain[]>;
  insert(entry: TimeEntryInsert): Promise<TimeEntryDomain>;
  update(id: string, patch: TimeEntryPatch): Promise<TimeEntryDomain | null>;
  softDelete(id: string): Promise<void>;
}

export function activityRepo(ctx: ScopedCtx): ActivityRepo {
  const { db, userId } = ctx;
  return {
    append: async (entry) => {
      const row = await db
        .insertInto('task_activity')
        .values({
          id: newRowId(),
          user_id: userId,
          task_id: entry.taskId,
          at: entry.at,
          kind: ActivityKindSchema.parse(entry.kind),
          data: entry.data ? JSON.stringify(entry.data) : null,
        })
        .returningAll()
        .executeTakeFirst();
      if (!row) throw new Error('insert activity failed');
      return activityRow(row);
    },
    listForTask: async (taskId) => {
      const rows = await db
        .selectFrom('task_activity')
        .selectAll()
        .where('user_id', '=', userId)
        .where('task_id', '=', taskId)
        .orderBy('at', 'asc')
        .execute();
      return rows.map(activityRow);
    },
  };
}

export function timeEntriesRepo(ctx: ScopedCtx): TimeEntriesRepo {
  const { db, userId } = ctx;
  return {
    find: async (id) => {
      const r = await db
        .selectFrom('time_entries')
        .selectAll()
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      return r ? timeEntryRow(r) : null;
    },
    listForTask: async (taskId) => {
      const rows = await db
        .selectFrom('time_entries')
        .selectAll()
        .where('user_id', '=', userId)
        .where('task_id', '=', taskId)
        .where('deleted_at', 'is', null)
        .orderBy('start_at', 'asc')
        .execute();
      return rows.map(timeEntryRow);
    },
    runningTimer: async () => {
      const r = await db
        .selectFrom('time_entries')
        .selectAll()
        .where('user_id', '=', userId)
        .where('end_at', 'is', null)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      return r ? timeEntryRow(r) : null;
    },
    listByRange: async (from, to) => {
      const rows = await db
        .selectFrom('time_entries')
        .selectAll()
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .where('start_at', '<', to)
        .where((eb) => eb.or([eb('end_at', 'is', null), eb('end_at', '>', from)]))
        .orderBy('start_at', 'asc')
        .execute();
      return rows.map(timeEntryRow);
    },
    insert: async (entry) => {
      const row = await db
        .insertInto('time_entries')
        .values({
          id: entry.id ?? newRowId(),
          user_id: userId,
          task_id: entry.taskId,
          start_at: entry.startAt,
          end_at: entry.endAt ?? null,
          source: TimeEntrySourceSchema.parse(entry.source),
          created_at: nowMs(),
          updated_at: nowMs(),
          deleted_at: null,
        })
        .returningAll()
        .executeTakeFirst();
      if (!row) throw new Error('insert time entry failed');
      return timeEntryRow(row);
    },
    update: async (id, patch) => {
      const set: Record<string, unknown> = { updated_at: nowMs() };
      if (patch.startAt !== undefined) set.start_at = patch.startAt;
      if (patch.endAt !== undefined) set.end_at = patch.endAt;
      const row = await db
        .updateTable('time_entries')
        .set({ ...set, version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirst();
      return row ? timeEntryRow(row) : null;
    },
    softDelete: async (id) => {
      await db
        .updateTable('time_entries')
        .set({ deleted_at: nowMs(), updated_at: nowMs(), version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .execute();
    },
  };
}