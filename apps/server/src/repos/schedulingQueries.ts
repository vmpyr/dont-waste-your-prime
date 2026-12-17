import { ScheduleSegmentSchema, type ScheduleSegment } from '@prime/contracts';
import type { ScopedCtx } from './mappers.ts';
import { parseJsonLenient } from './mappers.ts';

// Read-side queries the scheduling services need but the item repos don't
// expose. Lives in repos/ because direct Kysely calls are only allowed there
// Task/event/routine repo files stay untouched.

export interface BusyTaskRow {
  id: string;
  spaceId: string;
  status: string;
  startAt: number | null;
  endAt: number | null;
}

export interface DoneActualRow {
  spaceId: string;
  actualStart: number;
  actualEnd: number;
}

export interface Interval {
  from: number;
  to: number;
}

export interface FlexibleRoutineRow {
  id: string;
  schedule: ScheduleSegment[];
}

export function schedulingQueries(ctx: ScopedCtx) {
  const { db, userId } = ctx;
  return {
    /** Scheduled/in-progress/done tasks overlapping the range (busy set). */
    busyTasks: async (range: Interval): Promise<BusyTaskRow[]> => {
      const rows = await db
        .selectFrom('tasks')
        .select(['id', 'space_id', 'status', 'start_at', 'end_at'])
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .where('status', 'in', ['scheduled', 'in_progress', 'done'])
        .where('start_at', '<', range.to)
        .where('end_at', '>', range.from)
        .execute();
      return rows.map((r) => ({
        id: r.id,
        spaceId: r.space_id,
        status: r.status,
        startAt: r.start_at,
        endAt: r.end_at,
      }));
    },
    /** Done tasks finished at/after `from`, for productivity and learning. */
    doneActuals: async (from: number): Promise<DoneActualRow[]> => {
      const rows = await db
        .selectFrom('tasks')
        .select(['space_id', 'actual_start_at', 'finished_at'])
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .where('status', '=', 'done')
        .where('finished_at', '>=', from)
        .where('actual_start_at', 'is not', null)
        .execute();
      const out: DoneActualRow[] = [];
      for (const r of rows) {
        if (r.actual_start_at != null && r.finished_at != null) {
          out.push({ spaceId: r.space_id, actualStart: r.actual_start_at, actualEnd: r.finished_at });
        }
      }
      return out;
    },
    /** Planned minutes for a space in a range (status != skipped). */
    sumPlannedMin: async (spaceId: string, range: Interval): Promise<number> => {
      const rows = await db
        .selectFrom('tasks')
        .select(['start_at', 'end_at', 'estimate_min'])
        .where('user_id', '=', userId)
        .where('space_id', '=', spaceId)
        .where('deleted_at', 'is', null)
        .where('status', '!=', 'skipped')
        .where('start_at', '>=', range.from)
        .where('start_at', '<', range.to)
        .execute();
      let sum = 0;
      for (const r of rows) {
        if (r.start_at != null && r.end_at != null) sum += (r.end_at - r.start_at) / 60000;
        else sum += r.estimate_min;
      }
      return Math.round(sum);
    },
    /** occurrence_key of cancelled overrides, grouped by event. */
    cancelledOccurrences: async (): Promise<Map<string, Set<string>>> => {
      const rows = await db
        .selectFrom('event_overrides')
        .select(['event_id', 'occurrence_key'])
        .where('user_id', '=', userId)
        .where('cancelled', '=', 1)
        .where('deleted_at', 'is', null)
        .execute();
      const map = new Map<string, Set<string>>();
      for (const r of rows) {
        let set = map.get(r.event_id);
        if (!set) {
          set = new Set();
          map.set(r.event_id, set);
        }
        set.add(r.occurrence_key);
      }
      return map;
    },
    /** Non-archived flexible routines with their parsed schedule segments. */
    flexibleRoutines: async (): Promise<FlexibleRoutineRow[]> => {
      const rows = await db
        .selectFrom('routines')
        .select(['id', 'schedule'])
        .where('user_id', '=', userId)
        .where('mode', '=', 'flexible')
        .where('archived_at', 'is', null)
        .where('deleted_at', 'is', null)
        .execute();
      return rows.map((r) => ({
        id: r.id,
        schedule:
          parseJsonLenient(r.schedule, ScheduleSegmentSchema.array(), `routine:${r.id}`) ?? [],
      }));
    },
    /** Placed occurrences of a routine overlapping the range (minGap siblings). */
    scheduledByRoutine: async (routineId: string, range: Interval): Promise<Interval[]> => {
      const rows = await db
        .selectFrom('tasks')
        .select(['start_at', 'end_at'])
        .where('user_id', '=', userId)
        .where('routine_id', '=', routineId)
        .where('deleted_at', 'is', null)
        .where('status', 'in', ['scheduled', 'in_progress'])
        .where('start_at', '<', range.to)
        .where('end_at', '>', range.from)
        .execute();
      const out: Interval[] = [];
      for (const r of rows) {
        if (r.start_at != null && r.end_at != null) out.push({ from: r.start_at, to: r.end_at });
      }
      return out;
    },
  };
}

export type SchedulingQueries = ReturnType<typeof schedulingQueries>;
