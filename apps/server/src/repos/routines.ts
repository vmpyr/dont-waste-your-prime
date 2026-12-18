import {
  ReminderRuleSchema,
  ScheduleSegmentSchema,
  TemplateFieldSchema,
  type ReminderRule,
  type ScheduleSegment,
  type TemplateField,
} from '@prime/contracts';
import { sql, type InsertObject, type Selectable } from 'kysely';
import type { Database, RoutinesTable } from '../db/schema.ts';
import { escapeLike } from '../db/dialect.ts';
import { newRowId, nowMs, parseJson, parseJsonLenient, serializeJson, type ScopedCtx } from './mappers.ts';

export interface RoutineDomain {
  id: string;
  spaceId: string;
  projectId: string | null;
  title: string;
  mode: 'fixed' | 'flexible';
  schedule: ScheduleSegment[];
  estimateMin: number;
  priority: number;
  remindersMode: 'inherit' | 'custom' | 'none';
  reminders: ReminderRule[];
  noteTemplate: TemplateField[];
  defaultNotesMd: string;
  archivedAt: number | null;
  materializedThrough: string | null;
  createdAt: number;
  updatedAt: number;
  version: number;
  deletedAt: number | null;
}

export interface RoutineInsert {
  id?: string;
  spaceId: string;
  projectId?: string | null;
  title: string;
  mode: 'fixed' | 'flexible';
  schedule: ScheduleSegment[];
  estimateMin?: number;
  priority?: number;
  remindersMode?: 'inherit' | 'custom' | 'none';
  reminders?: ReminderRule[];
  noteTemplate?: TemplateField[];
  defaultNotesMd?: string;
  archivedAt?: number | null;
  materializedThrough?: string | null;
}

export interface RoutinePatch {
  spaceId?: string;
  projectId?: string | null;
  title?: string;
  mode?: 'fixed' | 'flexible';
  schedule?: ScheduleSegment[];
  estimateMin?: number;
  priority?: number;
  remindersMode?: 'inherit' | 'custom' | 'none';
  reminders?: ReminderRule[];
  noteTemplate?: TemplateField[];
  defaultNotesMd?: string;
  archivedAt?: number | null;
  materializedThrough?: string | null;
}

export interface RoutinesRepo {
  find(id: string): Promise<RoutineDomain | null>;
  findIncludingDeleted(id: string): Promise<RoutineDomain | null>;
  list(): Promise<RoutineDomain[]>;
  /** Case-insensitive title search for the palette (max 20). */
  searchByTitle(q: string, limit: number): Promise<RoutineDomain[]>;
  insert(data: RoutineInsert): Promise<RoutineDomain>;
  update(id: string, patch: RoutinePatch): Promise<RoutineDomain | null>;
  softDelete(id: string): Promise<void>;
  restore(id: string): Promise<void>;
}

function routineRow(r: Selectable<RoutinesTable>): RoutineDomain {
  return {
    id: r.id,
    spaceId: r.space_id,
    projectId: r.project_id,
    title: r.title,
    mode: r.mode,
    schedule: parseJsonLenient(r.schedule, ScheduleSegmentSchema.array(), `routine:${r.id}`) ?? [],
    estimateMin: r.estimate_min,
    priority: r.priority,
    remindersMode: r.reminders_mode,
    reminders: parseJson(r.reminders, ReminderRuleSchema.array()),
    noteTemplate: parseJson(r.note_template, TemplateFieldSchema.array()),
    defaultNotesMd: r.default_notes_md,
    archivedAt: r.archived_at,
    materializedThrough: r.materialized_through,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    version: r.version,
    deletedAt: r.deleted_at,
  };
}

function routineValues(data: RoutineInsert, userId: string): InsertObject<Database, 'routines'> {
  return {
    id: data.id ?? newRowId(),
    user_id: userId,
    space_id: data.spaceId,
    project_id: data.projectId ?? null,
    title: data.title,
    mode: data.mode,
    schedule: serializeJson(data.schedule),
    estimate_min: data.estimateMin ?? 60,
    priority: data.priority ?? 3,
    reminders_mode: data.remindersMode ?? 'inherit',
    reminders: serializeJson(data.reminders ?? []),
    note_template: serializeJson(data.noteTemplate ?? []),
    default_notes_md: data.defaultNotesMd ?? '',
    archived_at: data.archivedAt ?? null,
    materialized_through: data.materializedThrough ?? null,
    created_at: nowMs(),
    updated_at: nowMs(),
    deleted_at: null,
  };
}

function routinePatchValues(patch: RoutinePatch): Record<string, unknown> {
  const set: Record<string, unknown> = { updated_at: nowMs() };
  if (patch.spaceId !== undefined) set.space_id = patch.spaceId;
  if (patch.projectId !== undefined) set.project_id = patch.projectId;
  if (patch.title !== undefined) set.title = patch.title;
  if (patch.mode !== undefined) set.mode = patch.mode;
  if (patch.schedule !== undefined) set.schedule = serializeJson(patch.schedule);
  if (patch.estimateMin !== undefined) set.estimate_min = patch.estimateMin;
  if (patch.priority !== undefined) set.priority = patch.priority;
  if (patch.remindersMode !== undefined) set.reminders_mode = patch.remindersMode;
  if (patch.reminders !== undefined) set.reminders = serializeJson(patch.reminders);
  if (patch.noteTemplate !== undefined) set.note_template = serializeJson(patch.noteTemplate);
  if (patch.defaultNotesMd !== undefined) set.default_notes_md = patch.defaultNotesMd;
  if (patch.archivedAt !== undefined) set.archived_at = patch.archivedAt;
  if (patch.materializedThrough !== undefined) set.materialized_through = patch.materializedThrough;
  return set;
}

export function routinesRepo(ctx: ScopedCtx): RoutinesRepo {
  const { db, userId } = ctx;
  return {
    find: async (id) => {
      const r = await db
        .selectFrom('routines')
        .selectAll()
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      return r ? routineRow(r) : null;
    },
    findIncludingDeleted: async (id) => {
      const r = await db
        .selectFrom('routines')
        .selectAll()
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .executeTakeFirst();
      return r ? routineRow(r) : null;
    },
    list: async () => {
      const rows = await db
        .selectFrom('routines')
        .selectAll()
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .orderBy('created_at', 'desc')
        .execute();
      return rows.map(routineRow);
    },
    searchByTitle: async (q, limit) => {
      const rows = await db
        .selectFrom('routines')
        .selectAll()
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .where(sql<boolean>`lower(title) like lower(${`%${escapeLike(q)}%`}) escape '\\'`)
        .orderBy('title', 'asc')
        .limit(limit)
        .execute();
      return rows.map(routineRow);
    },
    insert: async (data) => {
      const row = await db
        .insertInto('routines')
        .values(routineValues(data, userId))
        .returningAll()
        .executeTakeFirst();
      if (!row) throw new Error('insert routine failed');
      return routineRow(row);
    },
    update: async (id, patch) => {
      const row = await db
        .updateTable('routines')
        .set({ ...routinePatchValues(patch), version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirst();
      return row ? routineRow(row) : null;
    },
    softDelete: async (id) => {
      await db
        .updateTable('routines')
        .set({ deleted_at: nowMs(), updated_at: nowMs(), version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .execute();
    },
    restore: async (id) => {
      await db
        .updateTable('routines')
        .set({ deleted_at: null, updated_at: nowMs(), version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .execute();
    },
  };
}
