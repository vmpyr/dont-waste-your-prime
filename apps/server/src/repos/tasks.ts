import {
  ReminderRuleSchema,
  TaskStatusSchema,
  TemplateValuesSchema,
  type ReflectionReason,
  type ReminderRule,
  type SkipReason,
  type TaskStatus,
  type TemplateValues,
} from '@prime/contracts';
import { sql, type InsertObject, type Selectable } from 'kysely';
import type { Database, TasksTable } from '../db/schema.ts';
import { escapeLike } from '../db/dialect.ts';
import {
  bi,
  newRowId,
  nowMs,
  parseJson,
  serializeJson,
  type Executor,
  type ScopedCtx,
} from './mappers.ts';

export interface TaskDomain {
  id: string;
  spaceId: string;
  projectId: string | null;
  title: string;
  notesMd: string;
  templateValues: TemplateValues;
  estimateMin: number;
  startAt: number | null;
  endAt: number | null;
  deadlineAt: number | null;
  deadlineAllDay: boolean;
  priority: number;
  status: TaskStatus;
  statusBeforeClose: string | null;
  remindersMode: 'inherit' | 'custom' | 'none';
  reminders: ReminderRule[];
  routineId: string | null;
  occurrenceDate: string | null;
  occurrenceSlot: number | null;
  slotStart: string | null;
  slotEnd: string | null;
  periodKey: string | null;
  detached: boolean;
  actualStartAt: number | null;
  finishedAt: number | null;
  actualDurationMin: number | null;
  reflectionReason: string | null;
  reflectionText: string | null;
  autoSkipped: boolean;
  logged: boolean;
  completedAt: number | null;
  createdAt: number;
  updatedAt: number;
  version: number;
  deletedAt: number | null;
}

export interface TaskInsert {
  /** Client-generated id (creates are offline-safe). */
  id?: string;
  spaceId: string;
  projectId?: string | null;
  title: string;
  notesMd?: string;
  templateValues?: TemplateValues;
  estimateMin: number;
  startAt?: number | null;
  endAt?: number | null;
  deadlineAt?: number | null;
  deadlineAllDay?: boolean;
  priority?: number;
  status?: TaskStatus;
  statusBeforeClose?: string | null;
  remindersMode?: 'inherit' | 'custom' | 'none';
  reminders?: ReminderRule[];
  routineId?: string | null;
  occurrenceDate?: string | null;
  occurrenceSlot?: number | null;
  slotStart?: string | null;
  slotEnd?: string | null;
  periodKey?: string | null;
  detached?: boolean;
  actualStartAt?: number | null;
  finishedAt?: number | null;
  actualDurationMin?: number | null;
  reflectionReason?: ReflectionReason | SkipReason | null;
  reflectionText?: string | null;
  autoSkipped?: boolean;
  logged?: boolean;
  completedAt?: number | null;
}

export type TaskPatch = Partial<TaskInsert>;

export interface TaskRange {
  from: number;
  to: number;
}

export interface TasksRepo {
  find(id: string): Promise<TaskDomain | null>;
  /** Find a row even when soft-deleted (restore flow). */
  findIncludingDeleted(id: string): Promise<TaskDomain | null>;
  /** Non-deleted tasks ordered by createdAt desc (id desc tiebreak). */
  list(): Promise<TaskDomain[]>;
  listByIds(ids: string[]): Promise<TaskDomain[]>;
  listByStatus(status: TaskStatus): Promise<TaskDomain[]>;
  /** start_at within [from, to). */
  listByStartRange(r: TaskRange): Promise<TaskDomain[]>;
  /** deadline_at within [from, to) — for unscheduled backlog + reports. */
  listByDeadlineRange(r: TaskRange): Promise<TaskDomain[]>;
  listByRoutine(routineId: string): Promise<TaskDomain[]>;
  findOccurrence(routineId: string, date: string, slot: number): Promise<TaskDomain | null>;
  findFlexible(routineId: string, periodKey: string, slot: number): Promise<TaskDomain | null>;
  /** All rows for a routine (incl. soft-deleted) — for materialize conflict checks. */
  listAllByRoutine(routineId: string): Promise<TaskDomain[]>;
  insert(data: TaskInsert): Promise<TaskDomain>;
  /** Upsert used by routine materialization — returns null on conflict (row exists). */
  insertOccurrence(data: TaskInsert): Promise<TaskDomain | null>;
  update(id: string, patch: TaskPatch): Promise<TaskDomain | null>;
  softDelete(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  /** Set updated_at + bump version (for a touch that mutates no business column). */
  bumpVersion(id: string): Promise<void>;
  /** Case-insensitive title search for the palette (max 20). */
  searchByTitle(q: string, limit: number): Promise<TaskDomain[]>;
  /** Hard-delete every occurrence of a routine (permanent routine delete). */
  hardDeleteByRoutine(routineId: string): Promise<void>;
  /**
   * Hard-delete future untouched occurrences: occurrence_date >= fromDate
   * (or period_key >= fromPeriodKey), scheduled/unscheduled, not detached, no
   * time entries, and either unplaced or starting after `now`.
   */
  deleteFutureOccurrences(
    routineId: string,
    fromDate: string,
    fromPeriodKey: string,
    now: number,
  ): Promise<number>;
  /** Same filter as deleteFutureOccurrences but soft-deletes (scope deletes). */
  softDeleteFuture(routineId: string, fromDate: string, fromPeriodKey: string): Promise<number>;
  /** Propagate non-schedule field changes to future non-detached occurrences. */
  updateFutureOccurrences(
    routineId: string,
    fromDate: string,
    fromPeriodKey: string,
    now: number,
    patch: TaskPatch,
  ): Promise<number>;
}

function taskRow(r: Selectable<TasksTable>): TaskDomain {
  return {
    id: r.id,
    spaceId: r.space_id,
    projectId: r.project_id,
    title: r.title,
    notesMd: r.notes_md,
    templateValues: parseJson(r.template_values, TemplateValuesSchema),
    estimateMin: r.estimate_min,
    startAt: r.start_at,
    endAt: r.end_at,
    deadlineAt: r.deadline_at,
    deadlineAllDay: r.deadline_all_day === 1,
    priority: r.priority,
    status: TaskStatusSchema.parse(r.status),
    statusBeforeClose: r.status_before_close,
    remindersMode: r.reminders_mode,
    reminders: parseJson(r.reminders, ReminderRuleSchema.array()),
    routineId: r.routine_id,
    occurrenceDate: r.occurrence_date,
    occurrenceSlot: r.occurrence_slot,
    slotStart: r.slot_start,
    slotEnd: r.slot_end,
    periodKey: r.period_key,
    detached: r.detached === 1,
    actualStartAt: r.actual_start_at,
    finishedAt: r.finished_at,
    actualDurationMin: r.actual_duration_min,
    reflectionReason: r.reflection_reason,
    reflectionText: r.reflection_text,
    autoSkipped: r.auto_skipped === 1,
    logged: r.logged === 1,
    completedAt: r.completed_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    version: r.version,
    deletedAt: r.deleted_at,
  };
}

function rowValues(data: TaskInsert, userId: string): InsertObject<Database, 'tasks'> {
  const t = TaskStatusSchema.parse(data.status ?? 'unscheduled');
  return {
    id: data.id ?? newRowId(),
    user_id: userId,
    space_id: data.spaceId,
    project_id: data.projectId ?? null,
    title: data.title,
    notes_md: data.notesMd ?? '',
    template_values: serializeJson(data.templateValues ?? {}),
    estimate_min: data.estimateMin,
    start_at: data.startAt ?? null,
    end_at: data.endAt ?? null,
    deadline_at: data.deadlineAt ?? null,
    deadline_all_day: data.deadlineAllDay === undefined ? 0 : bi(data.deadlineAllDay),
    priority: data.priority ?? 3,
    status: t,
    status_before_close: data.statusBeforeClose ?? null,
    reminders_mode: data.remindersMode ?? 'inherit',
    reminders: serializeJson(data.reminders ?? []),
    routine_id: data.routineId ?? null,
    occurrence_date: data.occurrenceDate ?? null,
    occurrence_slot: data.occurrenceSlot ?? null,
    slot_start: data.slotStart ?? null,
    slot_end: data.slotEnd ?? null,
    period_key: data.periodKey ?? null,
    detached: data.detached === undefined ? 0 : bi(data.detached),
    actual_start_at: data.actualStartAt ?? null,
    finished_at: data.finishedAt ?? null,
    actual_duration_min: data.actualDurationMin ?? null,
    reflection_reason: data.reflectionReason ?? null,
    reflection_text: data.reflectionText ?? null,
    auto_skipped: data.autoSkipped === undefined ? 0 : bi(data.autoSkipped),
    logged: data.logged === undefined ? 0 : bi(data.logged),
    completed_at: data.completedAt ?? null,
    created_at: nowMs(),
    updated_at: nowMs(),
    deleted_at: null,
  };
}

function patchValues(patch: TaskPatch): Record<string, unknown> {
  const set: Record<string, unknown> = { updated_at: nowMs() };
  if (patch.title !== undefined) set.title = patch.title;
  if (patch.spaceId !== undefined) set.space_id = patch.spaceId;
  if (patch.projectId !== undefined) set.project_id = patch.projectId;
  if (patch.notesMd !== undefined) set.notes_md = patch.notesMd;
  if (patch.templateValues !== undefined) set.template_values = serializeJson(patch.templateValues);
  if (patch.estimateMin !== undefined) set.estimate_min = patch.estimateMin;
  if (patch.startAt !== undefined) set.start_at = patch.startAt;
  if (patch.endAt !== undefined) set.end_at = patch.endAt;
  if (patch.deadlineAt !== undefined) set.deadline_at = patch.deadlineAt;
  if (patch.deadlineAllDay !== undefined) set.deadline_all_day = bi(patch.deadlineAllDay);
  if (patch.priority !== undefined) set.priority = patch.priority;
  if (patch.status !== undefined) set.status = TaskStatusSchema.parse(patch.status);
  if (patch.statusBeforeClose !== undefined) set.status_before_close = patch.statusBeforeClose;
  if (patch.remindersMode !== undefined) set.reminders_mode = patch.remindersMode;
  if (patch.reminders !== undefined) set.reminders = serializeJson(patch.reminders);
  if (patch.routineId !== undefined) set.routine_id = patch.routineId;
  if (patch.occurrenceDate !== undefined) set.occurrence_date = patch.occurrenceDate;
  if (patch.occurrenceSlot !== undefined) set.occurrence_slot = patch.occurrenceSlot;
  if (patch.slotStart !== undefined) set.slot_start = patch.slotStart;
  if (patch.slotEnd !== undefined) set.slot_end = patch.slotEnd;
  if (patch.periodKey !== undefined) set.period_key = patch.periodKey;
  if (patch.detached !== undefined) set.detached = bi(patch.detached);
  if (patch.actualStartAt !== undefined) set.actual_start_at = patch.actualStartAt;
  if (patch.finishedAt !== undefined) set.finished_at = patch.finishedAt;
  if (patch.actualDurationMin !== undefined) set.actual_duration_min = patch.actualDurationMin;
  if (patch.reflectionReason !== undefined) set.reflection_reason = patch.reflectionReason;
  if (patch.reflectionText !== undefined) set.reflection_text = patch.reflectionText;
  if (patch.autoSkipped !== undefined) set.auto_skipped = bi(patch.autoSkipped);
  if (patch.logged !== undefined) set.logged = bi(patch.logged);
  if (patch.completedAt !== undefined) set.completed_at = patch.completedAt;
  return set;
}

export function tasksRepo(ctx: ScopedCtx): TasksRepo {
  const { db, userId } = ctx;
  return {
    find: async (id) => {
      const r = await db
        .selectFrom('tasks')
        .selectAll()
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      return r ? taskRow(r) : null;
    },
    findIncludingDeleted: async (id) => {
      const r = await db
        .selectFrom('tasks')
        .selectAll()
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .executeTakeFirst();
      return r ? taskRow(r) : null;
    },
    list: async () => {
      const rows = await db
        .selectFrom('tasks')
        .selectAll()
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .execute();
      return rows.map(taskRow);
    },
    listByIds: async (ids) => {
      if (ids.length === 0) return [];
      const rows = await db
        .selectFrom('tasks')
        .selectAll()
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .where('id', 'in', ids)
        .execute();
      return rows.map(taskRow);
    },
    listByStatus: async (status) => {
      const rows = await db
        .selectFrom('tasks')
        .selectAll()
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .where('status', '=', status)
        .execute();
      return rows.map(taskRow);
    },
    listByStartRange: async (r) => {
      const rows = await db
        .selectFrom('tasks')
        .selectAll()
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .where('start_at', '>=', r.from)
        .where('start_at', '<', r.to)
        .execute();
      return rows.map(taskRow);
    },
    listByDeadlineRange: async (r) => {
      const rows = await db
        .selectFrom('tasks')
        .selectAll()
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .where('deadline_at', '>=', r.from)
        .where('deadline_at', '<', r.to)
        .execute();
      return rows.map(taskRow);
    },
    listByRoutine: async (routineId) => {
      const rows = await db
        .selectFrom('tasks')
        .selectAll()
        .where('user_id', '=', userId)
        .where('routine_id', '=', routineId)
        .where('deleted_at', 'is', null)
        .execute();
      return rows.map(taskRow);
    },
    listAllByRoutine: async (routineId) => {
      const rows = await db
        .selectFrom('tasks')
        .selectAll()
        .where('user_id', '=', userId)
        .where('routine_id', '=', routineId)
        .execute();
      return rows.map(taskRow);
    },
    findOccurrence: async (routineId, date, slot) => {
      const r = await db
        .selectFrom('tasks')
        .selectAll()
        .where('user_id', '=', userId)
        .where('routine_id', '=', routineId)
        .where('occurrence_date', '=', date)
        .where('occurrence_slot', '=', slot)
        .executeTakeFirst();
      return r ? taskRow(r) : null;
    },
    findFlexible: async (routineId, periodKey, slot) => {
      const r = await db
        .selectFrom('tasks')
        .selectAll()
        .where('user_id', '=', userId)
        .where('routine_id', '=', routineId)
        .where('period_key', '=', periodKey)
        .where('occurrence_slot', '=', slot)
        .executeTakeFirst();
      return r ? taskRow(r) : null;
    },
    insert: async (data) => {
      const row = await db
        .insertInto('tasks')
        .values(rowValues(data, userId))
        .returningAll()
        .executeTakeFirst();
      if (!row) throw new Error('insert task failed');
      return taskRow(row);
    },
    insertOccurrence: async (data) => {
      const row = await db
        .insertInto('tasks')
        .values(rowValues(data, userId))
        .onConflict((oc) => oc.doNothing())
        .returningAll()
        .executeTakeFirst();
      return row ? taskRow(row) : null;
    },
    update: async (id, patch) => {
      const row = await db
        .updateTable('tasks')
        .set({ ...patchValues(patch), version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirst();
      return row ? taskRow(row) : null;
    },
    softDelete: async (id) => {
      await db
        .updateTable('tasks')
        .set({ deleted_at: nowMs(), updated_at: nowMs(), version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .execute();
    },
    restore: async (id) => {
      await db
        .updateTable('tasks')
        .set({ deleted_at: null, updated_at: nowMs(), version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .execute();
    },
    bumpVersion: async (id) => {
      await db
        .updateTable('tasks')
        .set({ updated_at: nowMs(), version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .execute();
    },
    searchByTitle: async (q, limit) => {
      const rows = await db
        .selectFrom('tasks')
        .selectAll()
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .where(sql<boolean>`lower(title) like lower(${`%${escapeLike(q)}%`}) escape '\\'`)
        .orderBy('title', 'asc')
        .limit(limit)
        .execute();
      return rows.map(taskRow);
    },
    hardDeleteByRoutine: async (routineId) => {
      await db
        .deleteFrom('tasks')
        .where('user_id', '=', userId)
        .where('routine_id', '=', routineId)
        .execute();
    },
    deleteFutureOccurrences: async (routineId, fromDate, fromPeriodKey, now) => {
      const ids = await futureOccurrenceIds(db, userId, routineId, fromDate, fromPeriodKey, now);
      if (ids.length > 0) {
        await db.deleteFrom('tasks').where('user_id', '=', userId).where('id', 'in', ids).execute();
      }
      return ids.length;
    },
    softDeleteFuture: async (routineId, fromDate, fromPeriodKey) => {
      const ids = await futureOccurrenceIds(
        db,
        userId,
        routineId,
        fromDate,
        fromPeriodKey,
        Number.MAX_SAFE_INTEGER,
      );
      if (ids.length > 0) {
        await db
          .updateTable('tasks')
          .set({ deleted_at: nowMs(), updated_at: nowMs(), version: (eb) => eb('version', '+', 1) })
          .where('user_id', '=', userId)
          .where('id', 'in', ids)
          .execute();
      }
      return ids.length;
    },
    updateFutureOccurrences: async (routineId, fromDate, fromPeriodKey, now, patch) => {
      const ids = await futureOccurrenceIds(db, userId, routineId, fromDate, fromPeriodKey, now);
      if (ids.length === 0) return 0;
      const set: Record<string, unknown> = patchValues(patch);
      await db
        .updateTable('tasks')
        .set({ ...set, version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', 'in', ids)
        .execute();
      return ids.length;
    },
  };
}

/** Ids of future non-detached occurrences matching the edit/delete filter. */
async function futureOccurrenceIds(
  db: Executor,
  userId: string,
  routineId: string,
  fromDate: string,
  fromPeriodKey: string,
  now: number,
): Promise<string[]> {
  const [rows, withEntries] = await Promise.all([
    db
      .selectFrom('tasks')
      .select('id')
      .where('user_id', '=', userId)
      .where('routine_id', '=', routineId)
      .where('deleted_at', 'is', null)
      .where('detached', '=', 0)
      .where('status', 'in', ['scheduled', 'unscheduled'])
      .where((eb) =>
        eb.or([
          eb.and([eb('occurrence_date', 'is not', null), eb('occurrence_date', '>=', fromDate)]),
          eb.and([eb('period_key', 'is not', null), eb('period_key', '>=', fromPeriodKey)]),
        ]),
      )
      .where((eb) => eb.or([eb('start_at', 'is', null), eb('start_at', '>', now)]))
      .execute(),
    db
      .selectFrom('time_entries')
      .select('task_id')
      .where('user_id', '=', userId)
      .where('deleted_at', 'is', null)
      .execute(),
  ]);
  const entryIds = new Set(withEntries.map((r) => r.task_id));
  return rows.map((r) => r.id).filter((id) => !entryIds.has(id));
}
