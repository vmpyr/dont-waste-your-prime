import type {
  BoundarySettings,
  EpochMs,
  ReflectionKind,
  ReflectionReason,
  SkipReason,
  TaskDTO,
  TimeZone,
} from '@prime/contracts';
import { EARLY_REASONS, LATE_REASONS } from '@prime/contracts';
import { autoSkipAt, isNight } from '@prime/core';
import type { TaskDomain } from '../../repos/tasks.ts';

export interface TaskDtoContext {
  now: EpochMs;
  tz: TimeZone;
  boundaries: BoundarySettings;
  missedGraceMin: number;
  autoSkipAfterMin: number;
}

function reflectionKindOf(reason: string | null): ReflectionKind | null {
  if (reason == null) return null;
  if ((EARLY_REASONS as readonly string[]).includes(reason)) return 'early';
  if ((LATE_REASONS as readonly string[]).includes(reason)) return 'late';
  return null;
}

/** Map a stored task row to the TaskDTO (server-derived fields filled). */
export function taskToDto(t: TaskDomain, ctx: TaskDtoContext): TaskDTO {
  const closed = t.status === 'done' || t.status === 'skipped';
  const missed =
    !closed &&
    t.startAt != null &&
    t.endAt != null &&
    t.endAt < ctx.now - ctx.missedGraceMin * 60000;
  const autoSkipAt_ = autoSkipAt(
    { status: t.status, endAt: t.endAt },
    { missedGraceMin: ctx.missedGraceMin, autoSkipAfterMin: ctx.autoSkipAfterMin },
  );
  const nightPlaced =
    t.startAt != null && isNight(t.startAt, ctx.boundaries, ctx.tz);
  const durationMin =
    t.actualDurationMin ??
    (t.actualStartAt != null && t.finishedAt != null
      ? Math.round((t.finishedAt - t.actualStartAt) / 60000)
      : 0);

  return {
    id: t.id,
    spaceId: t.spaceId,
    projectId: t.projectId,
    title: t.title,
    notesMd: t.notesMd,
    templateValues: t.templateValues,
    estimateMin: t.estimateMin,
    startAt: t.startAt,
    endAt: t.endAt,
    deadlineAt: t.deadlineAt,
    deadlineAllDay: t.deadlineAllDay,
    priority: t.priority as 1 | 2 | 3 | 4,
    status: t.status,
    remindersMode: t.remindersMode,
    reminders: t.reminders,
    routineId: t.routineId,
    occurrenceDate: t.occurrenceDate,
    periodKey: t.periodKey,
    detached: t.detached,
    completion: closed
      ? {
          startedAt: t.actualStartAt,
          finishedAt: t.finishedAt,
          durationMin,
          reflectionKind: reflectionKindOf(t.reflectionReason),
          reflectionReason: t.reflectionReason as ReflectionReason | SkipReason | null,
          reflectionText: t.reflectionText,
          autoSkipped: t.autoSkipped,
          logged: t.logged,
        }
      : null,
    missed,
    missedAt: missed ? (t.endAt ?? t.deadlineAt) : null,
    autoSkipAt: autoSkipAt_,
    nightPlaced,
    hasNotes: t.notesMd.trim() !== '',
    timerRunning: false,
    version: t.version,
    updatedAt: t.updatedAt,
  };
}
