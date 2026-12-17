import type { EpochMs, ReflectionReason, SkipReason, TaskCompletion, TaskDTO, UserSettings } from '@prime/contracts';
import { autoSkipAt, isMissed, missedAt, reflectionKindFor, type TaskLike } from '@prime/core';
import { isNight } from '@prime/core';
import type { TimeEntryDomain } from '../../repos/activity.ts';
import type { TaskDomain, TaskPatch } from '../../repos/tasks.ts';

export interface TaskDtoCtx {
  now: EpochMs;
  settings: UserSettings;
  /** taskId -> running time entry (usually at most one). */
  runningTimers: Map<string, TimeEntryDomain>;
}

/** TaskDTO with all server-derived fields computed from the clock. */
export function taskToDto(t: TaskDomain, ctx: TaskDtoCtx): TaskDTO {
  const s = ctx.settings;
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
    priority: t.priority as TaskDTO['priority'],
    status: t.status,
    remindersMode: t.remindersMode,
    reminders: t.reminders,
    routineId: t.routineId,
    occurrenceDate: t.occurrenceDate,
    periodKey: t.periodKey,
    detached: t.detached,
    completion: completionOf(t, s),
    missed: isMissed(
      { status: t.status, endAt: t.endAt, deadlineAt: t.deadlineAt, routineId: t.routineId },
      ctx.now,
      { missedGraceMin: s.missedGraceMin },
    ),
    missedAt: missedAt(
      { status: t.status, endAt: t.endAt, deadlineAt: t.deadlineAt, routineId: t.routineId },
      { missedGraceMin: s.missedGraceMin },
    ),
    autoSkipAt: autoSkipAt({ status: t.status, endAt: t.endAt }, {
      missedGraceMin: s.missedGraceMin,
      autoSkipAfterMin: s.autoSkipAfterMin,
    }),
    nightPlaced: t.startAt != null ? isNight(t.startAt, s.dayBoundaries, s.timezone) : false,
    hasNotes: t.notesMd.length > 0 || Object.keys(t.templateValues).length > 0,
    timerRunning: ctx.runningTimers.has(t.id),
    version: t.version,
    updatedAt: t.updatedAt,
  };
}

export function completionOf(t: TaskDomain, s: UserSettings): TaskCompletion | null {
  if (t.status !== 'done' && t.status !== 'skipped') return null;
  const planned =
    t.startAt != null && t.endAt != null ? Math.round((t.endAt - t.startAt) / 60000) : t.estimateMin;
  const duration = Math.max(
    0,
    t.actualDurationMin ??
      (t.actualStartAt != null && t.finishedAt != null ? Math.round((t.finishedAt - t.actualStartAt) / 60000) : 0),
  );
  const kind =
    t.status === 'done'
      ? reflectionKindFor(duration, planned, {
          reflectionThreshold: s.reflectionThreshold,
          latePrefillMin: s.latePrefillMin,
        })
      : null;
  return {
    startedAt: t.actualStartAt,
    finishedAt: t.finishedAt,
    durationMin: duration,
    reflectionKind: kind,
    reflectionReason: t.reflectionReason as ReflectionReason | SkipReason | null,
    reflectionText: t.reflectionText ?? '',
    autoSkipped: t.autoSkipped,
    logged: t.logged,
  };
}

/** Structural TaskLike consumed by core/domain transitions. */
export function toTaskLike(t: TaskDomain) {
  return {
    status: t.status,
    startAt: t.startAt,
    endAt: t.endAt,
    estimateMin: t.estimateMin,
    routineId: t.routineId,
    deadlineAt: t.deadlineAt,
    deadlineAllDay: t.deadlineAllDay,
    actualStartAt: t.actualStartAt,
    finishedAt: t.finishedAt,
    actualDurationMin: t.actualDurationMin,
    reflectionReason: t.reflectionReason as ReflectionReason | SkipReason | null,
    reflectionText: t.reflectionText,
    autoSkipped: t.autoSkipped,
    logged: t.logged,
    statusBeforeClose: t.statusBeforeClose as TaskLike['statusBeforeClose'],
    notesMd: t.notesMd,
    templateValues: t.templateValues,
  };
}

/** TaskLike patch → storage patch. */
export function fromTaskLikePatch(p: Record<string, unknown>): TaskPatch {
  const out: TaskPatch = {};
  for (const key of [
    'status',
    'startAt',
    'endAt',
    'actualStartAt',
    'finishedAt',
    'actualDurationMin',
    'reflectionReason',
    'reflectionText',
    'autoSkipped',
    'logged',
    'statusBeforeClose',
    'notesMd',
    'templateValues',
  ] as const) {
    if (p[key] !== undefined) (out as Record<string, unknown>)[key] = p[key];
  }
  return out;
}
