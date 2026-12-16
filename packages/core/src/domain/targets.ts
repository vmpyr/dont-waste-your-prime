import type { EpochMs, TaskStatus } from '@prime/contracts';

export type TargetTask = {
  status: TaskStatus;
  startAt: EpochMs | null;
  endAt: EpochMs | null;
  estimateMin: number;
  finishedAt: EpochMs | null;
  actualDurationMin: number | null;
};

export type WeekRange = { from: EpochMs; to: EpochMs };

/** Done = actual minutes of done tasks finished in week; planned = planned minutes of tasks started in week (status ≠ skipped). */
export function targets(tasks: TargetTask[], week: WeekRange): { done: number; planned: number } {
  let done = 0;
  let planned = 0;
  for (const t of tasks) {
    if (t.status === 'done' && t.finishedAt != null && t.finishedAt >= week.from && t.finishedAt < week.to) {
      done += t.actualDurationMin ?? 0;
    }
    if (t.status !== 'skipped' && t.startAt != null && t.startAt >= week.from && t.startAt < week.to) {
      planned += t.endAt != null && t.endAt >= t.startAt ? Math.round((t.endAt - t.startAt) / 60000) : t.estimateMin;
    }
  }
  return { done, planned };
}