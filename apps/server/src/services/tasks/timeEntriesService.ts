import { ApiError, type TimeEntryDTO } from '@prime/contracts';
import type { TimeEntryDomain } from '../../repos/activity.ts';
import type { ServiceCtx } from '../context.ts';
import { itemHooks } from '../hooks/index.ts';
import { lww, taskRef, type Mut } from '../mut.ts';
import { timeEntryToDto } from './tasksService.ts';
import { loadTaskOr404 } from './tasksService.ts';

export async function createTimeEntry(
  ctx: ServiceCtx,
  taskId: string,
  startAt: number,
  endAt: number | undefined,
  baseVersion: number | undefined,
  id?: string,
): Promise<Mut<TimeEntryDTO>> {
  await loadTaskOr404(ctx, taskId);
  if (endAt != null && endAt <= startAt) {
    throw new ApiError('validation', 'endAt must be after startAt');
  }
  const entry = await ctx.repos.timeEntries.insert({ id, taskId, startAt, endAt: endAt ?? null, source: 'manual' });
  await itemHooks.onItemChanged(ctx, {
    ref: taskRef(taskId),
    oldIntervals: [],
    newIntervals: endAt != null ? [{ from: startAt, to: endAt }] : [],
  });
  return lww(baseVersion, 0, timeEntryToDto(entry));
}

export async function patchTimeEntry(
  ctx: ServiceCtx,
  id: string,
  patch: { startAt?: number; endAt?: number },
  baseVersion: number | undefined,
): Promise<Mut<TimeEntryDTO>> {
  const entry = await loadEntryOr404(ctx, id);
  const next = { startAt: patch.startAt ?? entry.startAt, endAt: patch.endAt !== undefined ? patch.endAt : entry.endAt };
  if (next.endAt != null && next.endAt <= next.startAt) {
    throw new ApiError('validation', 'endAt must be after startAt');
  }
  const updated = (await ctx.repos.timeEntries.update(id, patch)) ?? entry;
  await itemHooks.onItemChanged(ctx, {
    ref: taskRef(entry.taskId),
    oldIntervals: [],
    newIntervals: next.endAt != null ? [{ from: next.startAt, to: next.endAt }] : [],
  });
  return lww(baseVersion, entry.version, timeEntryToDto(updated));
}

export async function deleteTimeEntry(ctx: ServiceCtx, id: string): Promise<{ ok: true }> {
  const entry = await loadEntryOr404(ctx, id);
  await ctx.repos.timeEntries.softDelete(id);
  await itemHooks.onItemChanged(ctx, { ref: taskRef(entry.taskId), oldIntervals: [], newIntervals: [] });
  return { ok: true };
}

async function loadEntryOr404(ctx: ServiceCtx, id: string): Promise<TimeEntryDomain> {
  const entry = await ctx.repos.timeEntries.find(id);
  if (!entry) throw new ApiError('not_found', 'Time entry not found');
  return entry;
}
