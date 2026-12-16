import type { EpochMs, TaskStatus } from '@prime/contracts';

export type AutoSkipSettings = {
  missedGraceMin: number;
  autoSkipAfterMin: number;
};

export type AutoSkipTaskLike = {
  status: TaskStatus;
  endAt: EpochMs | null;
};

/** autoSkip — endAt + grace + autoSkipAfter. Null for non-scheduled tasks. */
export function autoSkipAt(task: AutoSkipTaskLike, s: AutoSkipSettings): EpochMs | null {
  if (task.status !== 'scheduled' || task.endAt == null) return null;
  return task.endAt + (s.missedGraceMin + s.autoSkipAfterMin) * 60000;
}