import type { ApiError, Interval, ReminderItemRef } from '@prime/contracts';
import type { TaskDomain } from '../repos/tasks.ts';

/**
 * LWW mutation result: the fresh entity plus whether the client's baseVersion
 * was older than the version the row had BEFORE this mutation wrote it.
 * Routes turn `conflict` into the `X-Prime-Conflict: overwritten` header via
 * registerEndpoint.
 */
export interface Mut<T> {
  data: T;
  conflict: boolean;
}

export function lww<T>(baseVersion: number | undefined, versionBefore: number, data: T): Mut<T> {
  return { data, conflict: baseVersion != null && baseVersion < versionBefore };
}

/** The occupied interval of a task, if any, for reports-stale bookkeeping. */
export function taskIntervals(t: Pick<TaskDomain, 'startAt' | 'endAt'>): Interval[] {
  if (t.startAt == null) return [];
  if (t.endAt != null) return [{ from: t.startAt, to: t.endAt }];
  return [{ from: t.startAt, to: t.startAt }];
}

export function taskRef(id: string): ReminderItemRef {
  return { kind: 'task', id };
}

export function eventRef(id: string): ReminderItemRef {
  return { kind: 'event', id };
}

export type { ApiError };
