import type { EpochMs, ReflectionReason, SkipReason, TaskStatus } from '@prime/contracts';

/**
 * Minimal structural task shape (camelCase subset of TaskDTO) accepted by
 * domain functions. Both server rows (after mapping) and client DTOs fit.
 */
export type TaskLike = {
  status: TaskStatus;
  startAt: EpochMs | null;
  endAt: EpochMs | null;
  estimateMin: number;
  routineId: string | null;
  deadlineAt: EpochMs | null;
  deadlineAllDay: boolean;
  actualStartAt: EpochMs | null;
  finishedAt: EpochMs | null;
  actualDurationMin: number | null;
  reflectionReason: ReflectionReason | SkipReason | null;
  reflectionText: string | null;
  autoSkipped: boolean;
  logged: boolean;
  statusBeforeClose: TaskStatus | null;
  notesMd: string;
  templateValues: Record<string, unknown>;
};