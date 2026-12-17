import { ApiError, type TimeEntryDTO, type TimerStateDTO } from '@prime/contracts';
import { transition } from '@prime/core';
import { repos } from '../../repos/index.ts';
import type { TimeEntryDomain } from '../../repos/activity.ts';
import type { ServiceCtx } from '../context.ts';
import { itemHooks } from '../hooks/index.ts';
import { lww, taskIntervals, taskRef, type Mut } from '../mut.ts';
import { taskToDto, toTaskLike, fromTaskLikePatch, type TaskDtoCtx } from '../tasks/mapping.ts';
import { loadTaskOr404, timeEntryToDto } from '../tasks/tasksService.ts';

type Repos = ReturnType<typeof repos>;

export async function getTimer(ctx: ServiceCtx): Promise<TimerStateDTO> {
  const entry = await ctx.repos.timeEntries.runningTimer();
  if (!entry) return { task: null, entry: null };
  const task = await ctx.repos.tasks.find(entry.taskId);
  const dtoCtx = await timerDtoContext(ctx);
  return {
    task: task ? taskToDto(task, dtoCtx) : null,
    entry: timeEntryToDto(entry),
  };
}

export async function startTimer(
  ctx: ServiceCtx,
  taskId: string,
  baseVersion: number | undefined,
): Promise<Mut<TimeEntryDTO>> {
  const task = await loadTaskOr404(ctx, taskId);
  const now = ctx.clock.now();
  const result = transition(toTaskLike(task), { type: 'startTimer' }, { now, estimateMin: task.estimateMin });
  if (!result.ok) throw new ApiError('invalid_transition', 'Cannot start a timer on this task', { id: taskId });

  const entry = await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    const running = await r.timeEntries.runningTimer();
    if (running && running.taskId !== taskId) {
      await r.timeEntries.update(running.id, { endAt: now });
      await restoreTaskAfterTimer(r, running.taskId);
    }
    const row = await r.timeEntries.insert({ taskId, startAt: now, source: 'timer' });
    const patch = fromTaskLikePatch(result.patch as Record<string, unknown>);
    if (Object.keys(patch).length > 0) await r.tasks.update(taskId, patch);
    for (const a of result.activity) {
      await r.taskActivity.append({ taskId, at: a.at, kind: a.kind, data: a.data });
    }
    return row;
  });
  const updatedTask = await ctx.repos.tasks.find(taskId);
  await itemHooks.onItemChanged(ctx, {
    ref: taskRef(taskId),
    oldIntervals: taskIntervals(task),
    newIntervals: updatedTask ? taskIntervals(updatedTask) : [],
  });
  ctx.bus.publish(ctx.userId, { type: 'timer', taskId, startAt: now });
  return lww(baseVersion, 0, timeEntryToDto(entry));
}

export async function stopTimer(ctx: ServiceCtx, notDone: boolean, baseVersion: number | undefined): Promise<Mut<TimeEntryDTO>> {
  const entry = await ctx.repos.timeEntries.runningTimer();
  if (!entry) throw new ApiError('conflict', 'No running timer');
  const now = ctx.clock.now();
  const updated = await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    const row = await r.timeEntries.update(entry.id, { endAt: now });
    const task = await r.tasks.find(entry.taskId);
    if (task && task.status === 'in_progress') {
      const result = transition(toTaskLike(task), { type: 'stopTimer' }, { now });
      if (result.ok) {
        const patch = fromTaskLikePatch(result.patch as Record<string, unknown>);
        if (Object.keys(patch).length > 0) await r.tasks.update(task.id, patch);
      }
    }
    return row;
  });
  const interval = { from: entry.startAt, to: now };
  await itemHooks.onItemChanged(ctx, { ref: taskRef(entry.taskId), oldIntervals: [], newIntervals: [interval] });
  ctx.bus.publish(ctx.userId, { type: 'timer', taskId: null, startAt: null });
  return lww(baseVersion, entry.version, timeEntryToDto(updated ?? entry));
}

export async function discardTimer(ctx: ServiceCtx, baseVersion: number | undefined): Promise<Mut<{ ok: true }>> {
  const entry = await ctx.repos.timeEntries.runningTimer();
  if (!entry) throw new ApiError('conflict', 'No running timer');
  await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    await r.timeEntries.softDelete(entry.id);
    await restoreTaskAfterTimer(r, entry.taskId);
  });
  await itemHooks.onItemChanged(ctx, { ref: taskRef(entry.taskId), oldIntervals: [], newIntervals: [] });
  ctx.bus.publish(ctx.userId, { type: 'timer', taskId: null, startAt: null });
  return lww(baseVersion, entry.version, { ok: true });
}

/** A discarded/closed timer returns its task to the pre-timer status. */
async function restoreTaskAfterTimer(r: Repos, taskId: string): Promise<void> {
  const task = await r.tasks.find(taskId);
  if (!task || task.status !== 'in_progress') return;
  if (task.statusBeforeClose === 'unscheduled') {
    // The timer back-filled start/end on an unscheduled task — clear them.
    await r.tasks.update(taskId, { status: 'unscheduled', startAt: null, endAt: null, statusBeforeClose: null });
  } else if (task.statusBeforeClose === 'scheduled') {
    await r.tasks.update(taskId, { status: 'scheduled', statusBeforeClose: null });
  }
}

async function timerDtoContext(ctx: ServiceCtx): Promise<TaskDtoCtx> {
  const settings = await ctx.repos.settings.get();
  const running = await ctx.repos.timeEntries.runningTimer();
  const runningTimers = new Map<string, TimeEntryDomain>();
  if (running) runningTimers.set(running.taskId, running);
  return { now: ctx.clock.now(), settings, runningTimers };
}
