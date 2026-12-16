// Pure helpers for the Overdue tab: row grouping + auto-skip countdown
// (tested in overdue.test.ts).
import type { TaskDTO } from '@prime/contracts';

export type OverdueGroup = 'missed' | 'deadline' | 'routine';

/** Group a task row: routines first, deadline-passed unscheduled, else missed. */
export function classifyOverdue(task: TaskDTO): OverdueGroup {
  if (task.routineId != null) return 'routine';
  if (task.status === 'unscheduled' && task.deadlineAt != null) return 'deadline';
  return 'missed';
}

export interface OverdueGroups {
  missed: TaskDTO[];
  deadline: TaskDTO[];
  routine: TaskDTO[];
}

/** Partition + order rows: oldest-missed first, soonest deadline first. */
export function groupOverdue(tasks: TaskDTO[]): OverdueGroups {
  const out: OverdueGroups = { missed: [], deadline: [], routine: [] };
  for (const t of tasks) out[classifyOverdue(t)].push(t);
  out.missed.sort((a, b) => (a.missedAt ?? a.endAt ?? 0) - (b.missedAt ?? b.endAt ?? 0));
  out.deadline.sort((a, b) => (a.deadlineAt ?? 0) - (b.deadlineAt ?? 0));
  out.routine.sort((a, b) => (a.occurrenceDate ?? '').localeCompare(b.occurrenceDate ?? ''));
  return out;
}

/** Remaining time until auto-skip, rounded down to whole hours/minutes. */
export function autoSkipRemaining(autoSkipAt: number, now: number): { hours: number; minutes: number } {
  const minutes = Math.max(0, Math.floor((autoSkipAt - now) / 60000));
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
}
