import type { EpochMs, TaskStatus } from '@prime/contracts';

export type MissedTaskLike = {
  status: TaskStatus;
  endAt: EpochMs | null;
  deadlineAt: EpochMs | null;
  routineId: string | null;
};

export type MissedSettings = { missedGraceMin: number };

/** Derived, never stored. */
export function isMissed(task: MissedTaskLike, now: EpochMs, s: MissedSettings): boolean {
  if (task.status === 'scheduled' && task.endAt != null && task.endAt + s.missedGraceMin * 60000 < now) return true;
  if (
    task.status === 'unscheduled' &&
    task.routineId == null &&
    task.deadlineAt != null &&
    task.deadlineAt < now
  ) {
    return true;
  }
  return false;
}

/** The instant at which the task became missed: endAt+grace or deadlineAt. */
export function missedAt(task: MissedTaskLike, s: MissedSettings): EpochMs | null {
  if (task.status === 'scheduled' && task.endAt != null) return task.endAt + s.missedGraceMin * 60000;
  if (task.status === 'unscheduled' && task.routineId == null && task.deadlineAt != null) return task.deadlineAt;
  return null;
}