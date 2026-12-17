import type {
  ActivityKind,
} from '@prime/contracts';
import { ActivityKindSchema } from '@prime/contracts';
import type {
  ReminderRule,
  RecurrenceRule,
  TaskStatus,
  TemplateValues,
  TimeEntrySource,
} from '@prime/contracts';
import { bi, nowMs, serializeJson, type ScopedCtx } from './mappers.ts';

export interface SpaceRowInsert {
  id: string;
  kind: 'calendar' | 'goal';
  name: string;
  color: string;
  icon: string;
  visible: boolean;
  sortOrder: number;
  weeklyTargetMin: number | null;
  defaultReminders: ReminderRule[];
  createdAt: number;
  updatedAt: number;
  version: number;
}

export interface ProjectRowInsert {
  id: string;
  spaceId: string;
  name: string;
  color: string;
  visible: boolean;
  sortOrder: number;
  weeklyTargetMin: number | null;
  defaultReminders: ReminderRule[];
  createdAt: number;
  updatedAt: number;
  version: number;
}

export interface TaskRowInsert {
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
  remindersMode: 'inherit' | 'custom' | 'none';
  reminders: ReminderRule[];
  routineId: string | null;
  occurrenceDate: string | null;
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
}

export interface EventRowInsert {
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
}

export interface RoutineRowInsert {
  id: string;
  spaceId: string;
  projectId: string | null;
  title: string;
  mode: 'fixed' | 'flexible';
  schedule: unknown[];
  estimateMin: number;
  priority: number;
  remindersMode: 'inherit' | 'custom' | 'none';
  reminders: ReminderRule[];
  noteTemplate: unknown[];
  defaultNotesMd: string;
  createdAt: number;
  updatedAt: number;
  version: number;
}

/**
 * Bulk write/read helpers for JSON import/export and ICS dedupe. User-scoped
 * like every repo; import calls run inside a transaction created by the service.
 */
export function dataioRepo(ctx: ScopedCtx) {
  const { db, userId } = ctx;

  return {
    async wipeUserData(): Promise<void> {
      const tables = [
        'task_activity',
        'time_entries',
        'tasks',
        'event_overrides',
        'events',
        'routines',
        'blocks',
        'suggestion_rejections',
        'weekly_reports',
        'projects',
        'spaces',
        'reminder_instances',
        'notifications',
      ] as const;
      for (const table of tables) {
        await db.deleteFrom(table).where('user_id', '=', userId).execute();
      }
    },
    /** Soft-deleted excluded; used by JSON export and ICS token scans. */
    async listAllTimeEntries(): Promise<Array<{ id: string; taskId: string; startAt: number; endAt: number | null; source: TimeEntrySource; createdAt: number; updatedAt: number; version: number }>> {
      const rows = await db
        .selectFrom('time_entries')
        .selectAll()
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .orderBy('start_at', 'asc')
        .execute();
      return rows.map((r) => ({
        id: r.id,
        taskId: r.task_id,
        startAt: r.start_at,
        endAt: r.end_at,
        source: r.source,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        version: r.version,
      }));
    },
    async listAllActivity(): Promise<Array<{ id: string; taskId: string; at: number; kind: ActivityKind; data: Record<string, unknown> | null }>> {
      const rows = await db
        .selectFrom('task_activity')
        .selectAll()
        .where('user_id', '=', userId)
        .orderBy('at', 'asc')
        .execute();
      return rows.map((r) => ({
        id: r.id,
        taskId: r.task_id,
        at: r.at,
        kind: ActivityKindSchema.parse(r.kind),
        data: r.data ? (JSON.parse(r.data) as Record<string, unknown>) : null,
      }));
    },
    async findEventByIcsUid(spaceId: string, icsUid: string): Promise<string | null> {
      const r = await db
        .selectFrom('events')
        .select('id')
        .where('user_id', '=', userId)
        .where('space_id', '=', spaceId)
        .where('ics_uid', '=', icsUid)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      return r?.id ?? null;
    },
    async insertSpace(row: SpaceRowInsert): Promise<void> {
      await db
        .insertInto('spaces')
        .values({
          id: row.id,
          user_id: userId,
          kind: row.kind,
          name: row.name,
          color: row.color,
          icon: row.icon,
          visible: bi(row.visible),
          archived_at: null,
          sort_order: row.sortOrder,
          weekly_target_min: row.weeklyTargetMin,
          default_reminders: serializeJson(row.defaultReminders),
          ics_token: null,
          created_at: row.createdAt,
          updated_at: row.updatedAt,
          version: row.version,
          deleted_at: null,
        })
        .execute();
    },
    async insertProject(row: ProjectRowInsert): Promise<void> {
      await db
        .insertInto('projects')
        .values({
          id: row.id,
          user_id: userId,
          space_id: row.spaceId,
          name: row.name,
          color: row.color,
          visible: bi(row.visible),
          archived_at: null,
          sort_order: row.sortOrder,
          weekly_target_min: row.weeklyTargetMin,
          default_reminders: serializeJson(row.defaultReminders),
          created_at: row.createdAt,
          updated_at: row.updatedAt,
          version: row.version,
          deleted_at: null,
        })
        .execute();
    },
    async insertTask(row: TaskRowInsert): Promise<void> {
      await db
        .insertInto('tasks')
        .values({
          id: row.id,
          user_id: userId,
          space_id: row.spaceId,
          project_id: row.projectId,
          title: row.title,
          notes_md: row.notesMd,
          template_values: serializeJson(row.templateValues),
          estimate_min: row.estimateMin,
          start_at: row.startAt,
          end_at: row.endAt,
          deadline_at: row.deadlineAt,
          deadline_all_day: bi(row.deadlineAllDay),
          priority: row.priority,
          status: row.status,
          status_before_close: null,
          reminders_mode: row.remindersMode,
          reminders: serializeJson(row.reminders),
          routine_id: row.routineId,
          occurrence_date: row.occurrenceDate,
          occurrence_slot: null,
          slot_start: null,
          slot_end: null,
          period_key: row.periodKey,
          detached: bi(row.detached),
          actual_start_at: row.actualStartAt,
          finished_at: row.finishedAt,
          actual_duration_min: row.actualDurationMin,
          reflection_reason: row.reflectionReason,
          reflection_text: row.reflectionText,
          auto_skipped: bi(row.autoSkipped),
          logged: bi(row.logged),
          completed_at: row.completedAt,
          created_at: row.createdAt,
          updated_at: row.updatedAt,
          version: row.version,
          deleted_at: null,
        })
        .execute();
    },
    async insertActivity(row: { id: string; taskId: string; at: number; kind: ActivityKind; data: Record<string, unknown> | null }): Promise<void> {
      await db
        .insertInto('task_activity')
        .values({
          id: row.id,
          user_id: userId,
          task_id: row.taskId,
          at: row.at,
          kind: row.kind,
          data: row.data ? JSON.stringify(row.data) : null,
        })
        .execute();
    },
    async insertTimeEntry(row: { id: string; taskId: string; startAt: number; endAt: number | null; source: TimeEntrySource; createdAt: number; updatedAt: number; version: number }): Promise<void> {
      await db
        .insertInto('time_entries')
        .values({
          id: row.id,
          user_id: userId,
          task_id: row.taskId,
          start_at: row.startAt,
          end_at: row.endAt,
          source: row.source,
          created_at: row.createdAt,
          updated_at: row.updatedAt,
          version: row.version,
          deleted_at: null,
        })
        .execute();
    },
    async insertEvent(row: EventRowInsert): Promise<void> {
      await db
        .insertInto('events')
        .values({
          id: row.id,
          user_id: userId,
          space_id: row.spaceId,
          project_id: row.projectId,
          title: row.title,
          notes_md: row.notesMd,
          all_day: bi(row.allDay),
          floating: bi(row.floating),
          busy: bi(row.busy),
          tz: row.tz,
          start_at: row.startAt,
          end_at: row.endAt,
          start_local: row.startLocal,
          end_local: row.endLocal,
          start_date: row.startDate,
          end_date: row.endDate,
          recurrence: row.recurrence ? serializeJson(row.recurrence) : null,
          since_year: row.sinceYear,
          since_label: row.sinceLabel,
          reminders_mode: row.remindersMode,
          reminders: serializeJson(row.reminders),
          ics_uid: row.icsUid,
          series_parent_id: row.seriesParentId,
          created_at: row.createdAt,
          updated_at: row.updatedAt,
          version: row.version,
          deleted_at: null,
        })
        .execute();
    },
    async insertEventOverride(row: { id: string; eventId: string; occurrenceKey: string; cancelled: boolean; patch: Record<string, unknown> }): Promise<void> {
      await db
        .insertInto('event_overrides')
        .values({
          id: row.id,
          user_id: userId,
          event_id: row.eventId,
          occurrence_key: row.occurrenceKey,
          cancelled: bi(row.cancelled),
          patch: serializeJson(row.patch),
          created_at: nowMs(),
          updated_at: nowMs(),
          version: 1,
          deleted_at: null,
        })
        .execute();
    },
    async insertRoutine(row: RoutineRowInsert): Promise<void> {
      await db
        .insertInto('routines')
        .values({
          id: row.id,
          user_id: userId,
          space_id: row.spaceId,
          project_id: row.projectId,
          title: row.title,
          mode: row.mode,
          schedule: serializeJson(row.schedule),
          estimate_min: row.estimateMin,
          priority: row.priority,
          reminders_mode: row.remindersMode,
          reminders: serializeJson(row.reminders),
          note_template: serializeJson(row.noteTemplate),
          default_notes_md: row.defaultNotesMd,
          archived_at: null,
          materialized_through: null,
          created_at: row.createdAt,
          updated_at: row.updatedAt,
          version: row.version,
          deleted_at: null,
        })
        .execute();
    },
    async insertBlock(row: { id: string; kind: "explicit" | "learned"; name: string; weekdays: number[]; start: string; end: string; confidence: number | null; source: "manual" | "history" | "rejection"; suppressed: boolean; evidence: Record<string, unknown>; createdAt: number; updatedAt: number; version: number }): Promise<void> {
      await db
        .insertInto('blocks')
        .values({
          id: row.id,
          user_id: userId,
          kind: row.kind,
          name: row.name,
          weekdays: serializeJson(row.weekdays),
          start: row.start,
          end: row.end,
          confidence: row.confidence,
          source: row.source,
          suppressed: bi(row.suppressed),
          evidence: serializeJson(row.evidence),
          created_at: row.createdAt,
          updated_at: row.updatedAt,
          version: row.version,
          deleted_at: null,
        })
        .execute();
    },
    async insertWeeklyReport(row: { id: string; weekStart: string; fromAt: number; toAt: number; partial: boolean; generatedAt: number; stale: boolean; data: unknown; createdAt: number; updatedAt: number; version: number }): Promise<void> {
      await db
        .insertInto('weekly_reports')
        .values({
          id: row.id,
          user_id: userId,
          week_start_date: row.weekStart,
          from_at: row.fromAt,
          to_at: row.toAt,
          partial: bi(row.partial),
          generated_at: row.generatedAt,
          stale: bi(row.stale),
          data: serializeJson(row.data),
          created_at: row.createdAt,
          updated_at: row.updatedAt,
          version: row.version,
          deleted_at: null,
        })
        // A merge can re-import a week the account already snapshotted.
        .onConflict((oc) => oc.columns(['user_id', 'week_start_date']).doNothing())
        .execute();
    },
  };
}

export type DataioRepo = ReturnType<typeof dataioRepo>;
