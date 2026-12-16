import { ActivityKindSchema } from '@prime/contracts';
import type { Selectable } from 'kysely';
import type { TaskActivityTable, TimeEntriesTable } from '../db/schema.ts';
import type { ScopedCtx } from './mappers.ts';

/**
 * Extra scoped queries the reports service needs (the reports repo stays
 * minimal; item repos stay untouched). User-scoped like every repo here.
 */
export function reportQueries(ctx: ScopedCtx) {
  const { db, userId } = ctx;

  return {
    /** Finished time entries whose start falls in [from, to). */
    async listTimeEntriesInRange(from: number, to: number): Promise<TimeEntryDomain[]> {
      const rows = await db
        .selectFrom('time_entries')
        .selectAll()
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .where('end_at', 'is not', null)
        .where('start_at', '>=', from)
        .where('start_at', '<', to)
        .execute();
      return rows.map(timeEntryRow);
    },
    /** `rescheduled` activity entries with at in [from, to) (report count). */
    async listRescheduledActivity(from: number, to: number): Promise<ActivityDomain[]> {
      const rows = await db
        .selectFrom('task_activity')
        .selectAll()
        .where('user_id', '=', userId)
        .where('kind', '=', 'rescheduled')
        .where('at', '>=', from)
        .where('at', '<', to)
        .execute();
      return rows.map(activityRow);
    },
  };
}

export interface TimeEntryDomain {
  id: string;
  taskId: string;
  startAt: number;
  endAt: number | null;
}

export interface ActivityDomain {
  id: string;
  taskId: string;
  at: number;
  kind: string;
}

function timeEntryRow(r: Selectable<TimeEntriesTable>): TimeEntryDomain {
  return {
    id: r.id,
    taskId: r.task_id,
    startAt: r.start_at,
    endAt: r.end_at,
  };
}

function activityRow(r: Selectable<TaskActivityTable>): ActivityDomain {
  return {
    id: r.id,
    taskId: r.task_id,
    at: r.at,
    kind: ActivityKindSchema.parse(r.kind),
  };
}
