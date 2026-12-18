import type { Transaction } from 'kysely';
import {
  ApiError,
  newId,
  ReflectionReasonSchema,
  SkipReasonSchema,
  type CompletionEdit,
  type RecurrenceRule,
  type ReminderRule,
  type Scope,
  type SkipReason,
  type TaskDTO,
  type TaskDraft,
  type TaskDetailDTO,
  type TimeEntryDTO,
  type UserSettings,
  type Weekday,
} from '@prime/contracts';
import type { Database } from '../../db/schema.ts';
import {
  addDays,
  expandFlexiblePeriods,
  isMissed,
  logicalDayOf,
  segmentFor,
  toLocal,
  transition,
} from '@prime/core';
import { repos } from '../../repos/index.ts';
import type { TimeEntryDomain } from '../../repos/activity.ts';
import type { RoutineDomain } from '../../repos/routines.ts';
import type { TaskDomain, TaskInsert, TaskPatch } from '../../repos/tasks.ts';
import type { ServiceCtx } from '../context.ts';
import { itemHooks } from '../hooks/index.ts';
import { lww, taskIntervals, taskRef, type Mut } from '../mut.ts';
import { assertOwnedRefs, channelsFromReminders } from '../ownership.ts';
import { materializeRoutine } from '../routines/materialize.ts';
import { fromTaskLikePatch, taskToDto, toTaskLike, type TaskDtoCtx } from './mapping.ts';

export interface TaskCreateInput extends TaskDraft {
  id: string;
}

export type TaskPatchInput = Partial<
  Pick<
    TaskDomain,
    | 'spaceId'
    | 'projectId'
    | 'title'
    | 'notesMd'
    | 'templateValues'
    | 'estimateMin'
    | 'startAt'
    | 'endAt'
    | 'deadlineAt'
    | 'deadlineAllDay'
    | 'priority'
    | 'remindersMode'
    | 'reminders'
  >
> & {
  /** Completion-record edit; allowed only on done/skipped tasks. */
  completion?: CompletionEdit;
};

type Repos = ReturnType<typeof repos>;

export async function createTask(ctx: ServiceCtx, input: TaskCreateInput, baseVersion: number | undefined): Promise<Mut<TaskDTO>> {
  await assertOwnedRefs(ctx, {
    spaceId: input.spaceId,
    projectId: input.projectId ?? null,
    channels: channelsFromReminders(input.reminders),
  });
  const settings = await ctx.repos.settings.get();
  const now = ctx.clock.now();
  if ((input.startAt != null) !== (input.endAt != null)) {
    throw new ApiError('validation', 'startAt and endAt must both be provided');
  }
  if (input.startAt != null && input.endAt != null && input.endAt <= input.startAt) {
    throw new ApiError('validation', 'endAt must be after startAt');
  }
  const scheduled = input.startAt != null && input.endAt != null;
  const insert: TaskInsert = {
    id: input.id,
    spaceId: input.spaceId,
    projectId: input.projectId ?? null,
    title: input.title,
    notesMd: input.notesMd ?? '',
    templateValues: input.templateValues ?? {},
    estimateMin: input.estimateMin ?? settings.defaultEstimateMin,
    startAt: input.startAt ?? null,
    endAt: input.endAt ?? null,
    deadlineAt: input.deadlineAt ?? null,
    deadlineAllDay: input.deadlineAllDay ?? false,
    priority: input.priority ?? settings.defaultPriority,
    remindersMode: input.remindersMode ?? 'inherit',
    reminders: input.reminders ?? [],
    status: scheduled ? 'scheduled' : 'unscheduled',
  };
  const created = await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    const row = await r.tasks.insert(insert);
    const space = await r.spaces.find(row.spaceId);
    await r.taskActivity.append({ taskId: row.id, at: now, kind: 'created', data: { space: space?.name ?? '' } });
    return row;
  });
  const dtoCtx = await dtoContext(ctx);
  await itemHooks.onItemChanged(ctx, {
    ref: taskRef(created.id),
    oldIntervals: [],
    newIntervals: taskIntervals(created),
  });
  return lww(baseVersion, 0, taskToDto(created, dtoCtx));
}

export async function patchTask(
  ctx: ServiceCtx,
  id: string,
  patch: TaskPatchInput,
  scope: Scope | undefined,
  baseVersion: number | undefined,
): Promise<Mut<TaskDTO>> {
  const task = await loadTaskOr404(ctx, id);
  // Body refs must be owned and the project must live in the task's current
  // space (or the body's new space) — checked before any branch writes.
  await assertOwnedRefs(
    ctx,
    {
      spaceId: patch.spaceId ?? null,
      projectId: patch.projectId ?? null,
      channels: channelsFromReminders(patch.reminders),
    },
    task.spaceId,
  );
  if (patch.completion !== undefined) {
    const updated = await editCompletion(ctx, task, patch.completion);
    const dtoCtx = await dtoContext(ctx);
    return lww(baseVersion, task.version, taskToDto(updated, dtoCtx));
  }
  const isOccurrence = task.routineId != null && (task.occurrenceDate != null || task.periodKey != null);
  if (isOccurrence && (scope === 'following' || scope === 'all')) {
    await editRoutineOccurrence(ctx, task, patch, scope);
    const updated = (await ctx.repos.tasks.find(id)) ?? task;
    const dtoCtx = await dtoContext(ctx);
    return lww(baseVersion, task.version, taskToDto(updated, dtoCtx));
  }

  const oldIntervals = taskIntervals(task);
  const now = ctx.clock.now();
  const storagePatch: TaskPatch = { ...patch };
  if (isOccurrence && scope === 'this') storagePatch.detached = true;
  // Keep the status consistent when times move via a plain PATCH: an
  // unscheduled task given a start+end becomes scheduled, and a scheduled
  // task losing both goes back to unscheduled (times may arrive one field at
  // a time, so only judge the pair).
  const hasTimes = storagePatch.startAt !== undefined || storagePatch.endAt !== undefined;
  if (hasTimes && !isOccurrence) {
    const startAt = storagePatch.startAt !== undefined ? storagePatch.startAt : task.startAt;
    const endAt = storagePatch.endAt !== undefined ? storagePatch.endAt : task.endAt;
    if (startAt != null && endAt != null && endAt <= startAt) {
      throw new ApiError('validation', 'endAt must be after startAt', { id });
    }
    if (task.status === 'unscheduled' && startAt != null && endAt != null) {
      storagePatch.status = 'scheduled';
    } else if (task.status === 'scheduled' && startAt == null && endAt == null) {
      storagePatch.status = 'unscheduled';
    }
  }
  const updated = await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    const row = await r.tasks.update(id, storagePatch);
    if (row) await r.taskActivity.append({ taskId: id, at: now, kind: 'edited' });
    return row;
  });
  const dtoCtx = await dtoContext(ctx);
  await itemHooks.onItemChanged(ctx, {
    ref: taskRef(id),
    oldIntervals,
    newIntervals: taskIntervals(updated ?? task),
  });
  return lww(baseVersion, task.version, taskToDto(updated ?? task, dtoCtx));
}

/** Edit the completion record of a done/skipped task (drawer, any time). */
async function editCompletion(ctx: ServiceCtx, task: TaskDomain, c: CompletionEdit): Promise<TaskDomain> {
  if (task.status !== 'done' && task.status !== 'skipped') {
    throw new ApiError('invalid_transition', 'Completion can only be edited on done or skipped tasks', { id: task.id });
  }
  const storage: TaskPatch = {};
  if (task.status === 'done') {
    if (c.reflectionReason !== undefined) {
      if (!ReflectionReasonSchema.safeParse(c.reflectionReason).success) {
        throw new ApiError('validation', 'Reflection reason invalid for a done task', { value: c.reflectionReason });
      }
      storage.reflectionReason = c.reflectionReason;
    }
    if (c.startedAt !== undefined || c.finishedAt !== undefined) {
      const startedAt = c.startedAt ?? task.actualStartAt;
      const finishedAt = c.finishedAt ?? task.finishedAt;
      if (startedAt != null && finishedAt != null && finishedAt < startedAt) {
        throw new ApiError('validation', 'finishedAt must not be before startedAt', {});
      }
      storage.actualStartAt = startedAt;
      storage.finishedAt = finishedAt;
      if (startedAt != null && finishedAt != null) {
        storage.actualDurationMin = Math.max(0, Math.round((finishedAt - startedAt) / 60000));
      }
    }
  } else {
    if (c.reflectionReason !== undefined) {
      if (!SkipReasonSchema.safeParse(c.reflectionReason).success) {
        throw new ApiError('validation', 'Skip reason invalid for a skipped task', { value: c.reflectionReason });
      }
      if (c.reflectionReason === 'no_reason' && task.reflectionReason !== 'no_reason') {
        throw new ApiError('validation', 'no_reason can only be kept, not newly assigned', {});
      }
      storage.reflectionReason = c.reflectionReason;
    }
  }
  if (c.reflectionText !== undefined) storage.reflectionText = c.reflectionText;

  const oldIntervals = taskIntervals(task);
  const updated = await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    const row = await r.tasks.update(task.id, storage);
    if (row) {
      await r.taskActivity.append({
        taskId: task.id,
        at: ctx.clock.now(),
        kind: 'reflection_edited',
        data: { finishedAt: c.finishedAt ?? task.finishedAt ?? null },
      });
    }
    return row;
  });
  if (!updated) throw new ApiError('not_found', 'Task not found');
  await itemHooks.onItemChanged(ctx, { ref: taskRef(task.id), oldIntervals, newIntervals: taskIntervals(updated) });
  return updated;
}

export async function deleteTask(ctx: ServiceCtx, id: string, scope: Scope | undefined): Promise<{ ok: true }> {
  const task = await loadTaskOr404(ctx, id);
  const isOccurrence = task.routineId != null && (task.occurrenceDate != null || task.periodKey != null);
  if (isOccurrence && (scope === 'following' || scope === 'all')) {
    const routine = task.routineId ? await ctx.repos.routines.find(task.routineId) : null;
    if (!routine) throw new ApiError('not_found', 'Routine not found');
    const win = await scopeWindow(ctx, ctx.repos, task, scope);
    await ctx.db.transaction().execute(async (trx) => {
      const r = repos({ db: trx, userId: ctx.userId });
      await r.tasks.softDeleteFuture(routine.id, win.fromDate, win.fromPeriodKey, ctx.clock.now());
      await r.tasks.softDelete(id);
    });
    await itemHooks.onItemChanged(ctx, { ref: taskRef(id), oldIntervals: taskIntervals(task), newIntervals: [] });
    return { ok: true };
  }
  await ctx.repos.tasks.softDelete(id);
  await itemHooks.onItemChanged(ctx, { ref: taskRef(id), oldIntervals: taskIntervals(task), newIntervals: [] });
  return { ok: true };
}

export async function restoreTask(ctx: ServiceCtx, id: string, baseVersion: number | undefined): Promise<Mut<TaskDTO>> {
  const task = await ctx.repos.tasks.findIncludingDeleted(id);
  if (!task || task.deletedAt == null) throw new ApiError('not_found', 'Task not found');
  await ctx.repos.tasks.restore(id);
  const updated = (await ctx.repos.tasks.find(id)) ?? task;
  const dtoCtx = await dtoContext(ctx);
  await itemHooks.onItemChanged(ctx, { ref: taskRef(id), oldIntervals: [], newIntervals: taskIntervals(updated) });
  return lww(baseVersion, task.version, taskToDto(updated, dtoCtx));
}

export async function scheduleTask(
  ctx: ServiceCtx,
  id: string,
  startAt: number,
  endAt: number,
  baseVersion: number | undefined,
): Promise<Mut<TaskDTO>> {
  const task = await loadTaskOr404(ctx, id);
  return runTransition(ctx, task, { type: 'schedule', startAt, endAt }, baseVersion);
}

export async function unscheduleTask(ctx: ServiceCtx, id: string, baseVersion: number | undefined): Promise<Mut<TaskDTO>> {
  const task = await loadTaskOr404(ctx, id);
  return runTransition(ctx, task, { type: 'unschedule' }, baseVersion);
}

export async function completeTask(
  ctx: ServiceCtx,
  id: string,
  body: {
    finishedAt: number;
    startedAt: number;
    reflectionReason?: string;
    reflectionText?: string;
    notesMd?: string;
    templateValues?: Record<string, unknown>;
  },
  baseVersion: number | undefined,
): Promise<Mut<TaskDTO>> {
  if (body.finishedAt < body.startedAt) {
    throw new ApiError('validation', 'finishedAt must not be before startedAt', {});
  }
  const task = await loadTaskOr404(ctx, id);
  const payload = {
    finishedAt: body.finishedAt,
    startedAt: body.startedAt,
    reflectionReason: body.reflectionReason as import('@prime/contracts').ReflectionReason | undefined,
    reflectionText: body.reflectionText,
    notesMd: body.notesMd,
    templateValues: body.templateValues,
  };
  return runTransition(ctx, task, { type: 'complete', payload }, baseVersion);
}

export async function skipTask(
  ctx: ServiceCtx,
  id: string,
  reason: SkipReason,
  text: string | undefined,
  baseVersion: number | undefined,
): Promise<Mut<TaskDTO>> {
  const task = await loadTaskOr404(ctx, id);
  return runTransition(ctx, task, { type: 'skip', reason, text }, baseVersion);
}

export async function reopenTask(ctx: ServiceCtx, id: string, baseVersion: number | undefined): Promise<Mut<TaskDTO>> {
  const task = await loadTaskOr404(ctx, id);
  return runTransition(ctx, task, { type: 'reopen' }, baseVersion);
}

export async function applyMove(
  ctx: ServiceCtx,
  id: string,
  scope: 'following' | 'all',
  baseVersion: number | undefined,
): Promise<Mut<TaskDTO>> {
  const task = await loadTaskOr404(ctx, id);
  if (task.routineId == null || !task.detached || task.startAt == null || task.endAt == null) {
    throw new ApiError('invalid_transition', 'apply-move requires a moved (detached) routine occurrence', { id });
  }
  const routine = await ctx.repos.routines.find(task.routineId);
  if (!routine) throw new ApiError('not_found', 'Routine not found');
  const settings = await ctx.repos.settings.get();
  const tz = settings.timezone;
  const newSlot = { start: toLocal(task.startAt, tz).time, end: toLocal(task.endAt, tz).time };

  await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    const updatedRoutine = await applySlotChange(ctx, r, routine, task, newSlot, scope);
    await materializeRoutine(ctx, updatedRoutine, { trx });
  });
  const updated = (await ctx.repos.tasks.find(id)) ?? task;
  const dtoCtx = await dtoContext(ctx);
  await itemHooks.onItemChanged(ctx, { ref: taskRef(id), oldIntervals: taskIntervals(task), newIntervals: taskIntervals(updated) });
  return lww(baseVersion, task.version, taskToDto(updated, dtoCtx));
}

export async function duplicateTask(ctx: ServiceCtx, id: string, baseVersion: number | undefined): Promise<Mut<TaskDTO>> {
  const task = await loadTaskOr404(ctx, id);
  const insert: TaskInsert = {
    id: newId(),
    spaceId: task.spaceId,
    projectId: task.projectId,
    title: task.title,
    notesMd: task.notesMd,
    templateValues: task.templateValues,
    estimateMin: task.estimateMin,
    deadlineAt: task.deadlineAt,
    deadlineAllDay: task.deadlineAllDay,
    priority: task.priority,
    remindersMode: task.remindersMode,
    reminders: task.reminders,
    status: 'unscheduled',
  };
  const created = await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    const row = await r.tasks.insert(insert);
    const space = await r.spaces.find(row.spaceId);
    await r.taskActivity.append({ taskId: row.id, at: ctx.clock.now(), kind: 'created', data: { space: space?.name ?? '' } });
    return row;
  });
  const dtoCtx = await dtoContext(ctx);
  await itemHooks.onItemChanged(ctx, { ref: taskRef(created.id), oldIntervals: [], newIntervals: [] });
  return lww(baseVersion, 0, taskToDto(created, dtoCtx));
}

export async function listUnscheduled(ctx: ServiceCtx): Promise<TaskDTO[]> {
  const [tasks, routines, settings] = await Promise.all([
    ctx.repos.tasks.list(),
    ctx.repos.routines.list(),
    ctx.repos.settings.get(),
  ]);
  const dtoCtx = await dtoContext(ctx);
  const now = ctx.clock.now();
  const today = logicalDayOf(now, settings.dayBoundaries, settings.timezone);
  const weekStart = settings.resolvedLocale.weekStart;

  const flexibleIds = new Set<string>();
  for (const routine of routines) {
    if (routine.archivedAt != null || routine.mode !== 'flexible') continue;
    const seg = segmentFor(routine.schedule, today);
    if (!seg || seg.mode !== 'flexible') continue;
    const periods = expandFlexiblePeriods(seg.rule, today, addDays(today, 400), weekStart).slice(0, 1);
    for (const p of periods) {
      for (const t of tasks) {
        if (t.routineId === routine.id && t.periodKey === p.periodKey && t.status === 'unscheduled') {
          flexibleIds.add(t.id);
        }
      }
    }
  }

  const backlog = tasks.filter(
    (t) =>
      t.routineId == null &&
      t.status === 'unscheduled' &&
      !isMissed({ status: t.status, endAt: t.endAt, deadlineAt: t.deadlineAt, routineId: t.routineId }, now, {
        missedGraceMin: settings.missedGraceMin,
      }),
  );
  const rows = [...backlog, ...tasks.filter((t) => flexibleIds.has(t.id))];
  rows.sort(
    (a, b) =>
      a.priority - b.priority || (a.deadlineAt ?? Number.MAX_SAFE_INTEGER) - (b.deadlineAt ?? Number.MAX_SAFE_INTEGER) || b.createdAt - a.createdAt,
  );
  return rows.map((t) => taskToDto(t, dtoCtx));
}

export async function listOverdue(ctx: ServiceCtx): Promise<TaskDTO[]> {
  const [tasks, settings] = await Promise.all([ctx.repos.tasks.list(), ctx.repos.settings.get()]);
  const dtoCtx = await dtoContext(ctx);
  const now = ctx.clock.now();
  const missed = tasks.filter((t) =>
    isMissed({ status: t.status, endAt: t.endAt, deadlineAt: t.deadlineAt, routineId: t.routineId }, now, {
      missedGraceMin: settings.missedGraceMin,
    }),
  );
  missed.sort((a, b) => missedAtMs(a, settings) - missedAtMs(b, settings) || a.priority - b.priority || b.createdAt - a.createdAt);
  return missed.map((t) => taskToDto(t, dtoCtx));
}

export async function getTaskDetail(ctx: ServiceCtx, id: string): Promise<TaskDetailDTO> {
  const task = await loadTaskOr404(ctx, id);
  const [activity, timeEntries, dtoCtx] = await Promise.all([
    ctx.repos.taskActivity.listForTask(id),
    ctx.repos.timeEntries.listForTask(id),
    dtoContext(ctx),
  ]);
  return {
    task: taskToDto(task, dtoCtx),
    activity: activity.map((a) => ({ id: a.id, taskId: a.taskId, at: a.at, kind: a.kind, data: a.data })),
    timeEntries: timeEntries.map(timeEntryToDto),
  };
}

// ---- internals ----

async function dtoContext(ctx: ServiceCtx): Promise<TaskDtoCtx> {
  const [settings, running] = await Promise.all([ctx.repos.settings.get(), ctx.repos.timeEntries.runningTimer()]);
  const runningTimers = new Map<string, TimeEntryDomain>();
  if (running) runningTimers.set(running.taskId, running);
  return { now: ctx.clock.now(), settings, runningTimers };
}

export async function loadTaskOr404(ctx: ServiceCtx, id: string): Promise<TaskDomain> {
  const task = await ctx.repos.tasks.find(id);
  if (!task) throw new ApiError('not_found', 'Task not found');
  return task;
}

async function runTransition(
  ctx: ServiceCtx,
  task: TaskDomain,
  action: Parameters<typeof transition>[1],
  baseVersion: number | undefined,
): Promise<Mut<TaskDTO>> {
  const oldIntervals = taskIntervals(task);
  const now = ctx.clock.now();
  const result = transition(toTaskLike(task), action, { now });
  if (!result.ok) throw new ApiError('invalid_transition', 'Illegal task transition', { id: task.id });
  const patch: TaskPatch = { ...fromTaskLikePatch(result.patch as Record<string, unknown>) };
  if (action.type === 'complete') patch.completedAt = now;
  if (action.type === 'reopen') patch.completedAt = null;
  const updated = await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    const row = await r.tasks.update(task.id, patch);
    if (row) {
      for (const a of result.activity) {
        await r.taskActivity.append({ taskId: task.id, at: a.at, kind: a.kind, data: a.data });
      }
    }
    return row;
  });
  const dtoCtx = await dtoContext(ctx);
  await itemHooks.onItemChanged(ctx, { ref: taskRef(task.id), oldIntervals, newIntervals: taskIntervals(updated ?? task) });
  return lww(baseVersion, task.version, taskToDto(updated ?? task, dtoCtx));
}

/** This/following/all routine occurrence edits. */
async function editRoutineOccurrence(ctx: ServiceCtx, task: TaskDomain, patch: TaskPatchInput, scope: 'following' | 'all'): Promise<void> {
  const routine = task.routineId ? await ctx.repos.routines.find(task.routineId) : null;
  if (!routine) throw new ApiError('not_found', 'Routine not found');
  await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    await applyScopeEdit(ctx, r, routine, task, patch, scope, trx);
  });
}

async function applyScopeEdit(
  ctx: ServiceCtx,
  r: Repos,
  routine: RoutineDomain,
  task: TaskDomain,
  patch: TaskPatchInput,
  scope: 'following' | 'all',
  trx: Transaction<Database>,
): Promise<RoutineDomain> {
  const settings = await r.settings.get();
  const tz = settings.timezone;
  const now = ctx.clock.now();
  const win = await scopeWindow(ctx, r, task, scope);
  let schedule = routine.schedule;

  const timeChanged = patch.startAt !== undefined || patch.endAt !== undefined;
  if (timeChanged) {
    const newSlot = slotFromPatch(patch, task, tz);
    const seg = segmentFor(routine.schedule, win.fromDate);
    if (newSlot != null && seg) {
      if (seg.mode === 'fixed' && task.occurrenceDate != null) {
        const weekday = Temporal.PlainDate.from(task.occurrenceDate).dayOfWeek as Weekday;
        const rule = replaceSlotInRule(seg.rule, weekday, task.occurrenceSlot ?? 0, newSlot);
        schedule = replaceScheduleFrom(schedule, win.fromDate, { effectiveFrom: win.fromDate, mode: 'fixed', rule });
      } else if (seg.mode === 'flexible') {
        schedule = replaceScheduleFrom(schedule, win.fromDate, {
          effectiveFrom: win.fromDate,
          mode: 'flexible',
          rule: { ...seg.rule },
        });
      }
    }
  }

  const nonSchedule = nonSchedulePatch(patch);
  const needsEdit = timeChanged || patch.spaceId !== undefined || patch.projectId !== undefined || Object.keys(nonSchedule).length > 0;
  if (needsEdit) {
    const routinePatch: RoutinePatch = {};
    if (timeChanged) routinePatch.schedule = schedule;
    if (patch.title !== undefined) routinePatch.title = patch.title;
    if (patch.spaceId !== undefined) routinePatch.spaceId = patch.spaceId;
    if (patch.projectId !== undefined) routinePatch.projectId = patch.projectId;
    if (patch.priority !== undefined) routinePatch.priority = patch.priority;
    if (patch.remindersMode !== undefined) routinePatch.remindersMode = patch.remindersMode;
    if (patch.reminders !== undefined) routinePatch.reminders = patch.reminders;
    if (patch.estimateMin !== undefined) routinePatch.estimateMin = patch.estimateMin;
    if (patch.notesMd !== undefined) routinePatch.defaultNotesMd = patch.notesMd;
    const updatedRoutine = (await r.routines.update(routine.id, routinePatch)) ?? routine;

    await r.tasks.deleteFutureOccurrences(routine.id, win.fromDate, win.fromPeriodKey, now);
    if (Object.keys(nonSchedule).length > 0) {
      await r.tasks.updateFutureOccurrences(routine.id, win.fromDate, win.fromPeriodKey, now, nonSchedule);
    }
    await materializeRoutine(ctx, updatedRoutine, { trx });
    return updatedRoutine;
  }
  return routine;
}

type RoutinePatch = {
  schedule?: RoutineDomain['schedule'];
  title?: string;
  spaceId?: string;
  projectId?: string | null;
  priority?: number;
  remindersMode?: 'inherit' | 'custom' | 'none';
  reminders?: ReminderRule[];
  estimateMin?: number;
  defaultNotesMd?: string;
};

/** Replace every segment with effectiveFrom >= date by the new segment. */
function replaceScheduleFrom(
  schedule: RoutineDomain['schedule'],
  date: string,
  seg: RoutineDomain['schedule'][number],
): RoutineDomain['schedule'] {
  return [...schedule.filter((s) => s.effectiveFrom < date), seg];
}

function slotFromPatch(patch: TaskPatchInput, task: TaskDomain, tz: string): { start: string; end: string } | null {
  const start = patch.startAt ?? task.startAt;
  const end = patch.endAt ?? task.endAt;
  if (start == null || end == null) return null;
  return { start: toLocal(start, tz).time, end: toLocal(end, tz).time };
}

function nonSchedulePatch(patch: TaskPatchInput): TaskPatch {
  const out: TaskPatch = {};
  if (patch.title !== undefined) out.title = patch.title;
  if (patch.notesMd !== undefined) out.notesMd = patch.notesMd;
  if (patch.templateValues !== undefined) out.templateValues = patch.templateValues;
  if (patch.estimateMin !== undefined) out.estimateMin = patch.estimateMin;
  if (patch.priority !== undefined) out.priority = patch.priority;
  if (patch.remindersMode !== undefined) out.remindersMode = patch.remindersMode;
  if (patch.reminders !== undefined) out.reminders = patch.reminders;
  if (patch.spaceId !== undefined) out.spaceId = patch.spaceId;
  if (patch.projectId !== undefined) out.projectId = patch.projectId;
  return out;
}

function replaceSlotInRule(rule: RecurrenceRule, weekday: Weekday, slotIndex: number, newSlot: { start: string; end: string }): RecurrenceRule {
  if (rule.freq === 'weekly' && rule.rows && rule.rows.length > 0) {
    return {
      ...rule,
      rows: rule.rows.map((row) =>
        row.weekdays.includes(weekday) ? { ...row, slots: row.slots.map((s, i) => (i === slotIndex ? newSlot : s)) } : row,
      ),
    };
  }
  return { ...rule, slots: (rule.slots ?? []).map((s, i) => (i === slotIndex ? newSlot : s)) };
}

async function applySlotChange(
  ctx: ServiceCtx,
  r: Repos,
  routine: RoutineDomain,
  task: TaskDomain,
  newSlot: { start: string; end: string },
  scope: 'following' | 'all',
): Promise<RoutineDomain> {
  const now = ctx.clock.now();
  const win = await scopeWindow(ctx, r, task, scope);
  const seg = segmentFor(routine.schedule, win.fromDate);
  if (!seg || seg.mode !== 'fixed' || task.occurrenceDate == null) {
    throw new ApiError('invalid_transition', 'Cannot apply a slot move to this routine', { id: task.id });
  }
  const weekday = Temporal.PlainDate.from(task.occurrenceDate).dayOfWeek as Weekday;
  const rule = replaceSlotInRule(seg.rule, weekday, task.occurrenceSlot ?? 0, newSlot);
  const schedule = replaceScheduleFrom(routine.schedule, win.fromDate, { effectiveFrom: win.fromDate, mode: 'fixed', rule });
  const updated = (await r.routines.update(routine.id, { schedule })) ?? routine;
  await r.tasks.deleteFutureOccurrences(routine.id, win.fromDate, win.fromPeriodKey, now);
  return updated;
}

interface ScopeWindow {
  fromDate: string;
  fromPeriodKey: string;
}

async function scopeWindow(ctx: ServiceCtx, r: Repos, task: TaskDomain, scope: 'following' | 'all'): Promise<ScopeWindow> {
  const settings: UserSettings = await r.settings.get();
  const today = logicalDayOf(ctx.clock.now(), settings.dayBoundaries, settings.timezone);
  if (scope === 'all') return { fromDate: today, fromPeriodKey: '~' };
  if (task.occurrenceDate != null) {
    return { fromDate: task.occurrenceDate > today ? task.occurrenceDate : today, fromPeriodKey: '~' };
  }
  return { fromDate: today, fromPeriodKey: task.periodKey ?? '~' };
}

function missedAtMs(t: TaskDomain, settings: { missedGraceMin: number }): number {
  if (t.status === 'scheduled' && t.endAt != null) return t.endAt + settings.missedGraceMin * 60000;
  if (t.status === 'unscheduled' && t.deadlineAt != null) return t.deadlineAt;
  return 0;
}

export function timeEntryToDto(e: TimeEntryDomain): TimeEntryDTO {
  return {
    id: e.id,
    taskId: e.taskId,
    startAt: e.startAt,
    endAt: e.endAt,
    source: e.source,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
    version: e.version,
  };
}
