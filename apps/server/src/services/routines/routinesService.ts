import {
  ApiError,
  type RoutineDTO,
  type RoutineDetailDTO,
  type RoutineDraft,
  type RoutinePreviewResponse,
} from '@prime/contracts';
import {
  addDays,
  expandDates,
  expandFlexiblePeriods,
  logicalDayOf,
  periodKeyFor,
  segmentFor,
} from '@prime/core';
import { repos } from '../../repos/index.ts';
import type { RoutineDomain, RoutineInsert, RoutinePatch } from '../../repos/routines.ts';
import type { TaskDomain } from '../../repos/tasks.ts';
import type { ServiceCtx } from '../context.ts';
import { itemHooks } from '../hooks/index.ts';
import { lww, type Mut } from '../mut.ts';
import { assertOwnedRefs, channelsFromReminders } from '../ownership.ts';
import { materializeRoutine } from './materialize.ts';
import { routineStats } from './stats.ts';

export interface RoutineCreateInput extends RoutineDraft {
  id: string;
}

export async function createRoutine(ctx: ServiceCtx, input: RoutineCreateInput, baseVersion: number | undefined): Promise<Mut<RoutineDTO>> {
  await assertOwnedRefs(ctx, {
    spaceId: input.spaceId,
    projectId: input.projectId ?? null,
    channels: channelsFromReminders(input.reminders),
  });
  const settings = await ctx.repos.settings.get();
  const today = logicalDayOf(ctx.clock.now(), settings.dayBoundaries, settings.timezone);
  const insert: RoutineInsert = {
    id: input.id,
    spaceId: input.spaceId,
    projectId: input.projectId ?? null,
    title: input.title,
    mode: input.mode,
    // The client's "today" (browser timezone) can be a day ahead of the
    // server's logical day; a future effectiveFrom would make the segment
    // non-effective and produce no occurrences. Clamp to the server's today.
    schedule: input.schedule.map((s) => ({ ...s, effectiveFrom: s.effectiveFrom > today ? today : s.effectiveFrom })),
    estimateMin: input.estimateMin,
    priority: input.priority,
    remindersMode: input.remindersMode,
    reminders: input.reminders,
    noteTemplate: input.noteTemplate,
    defaultNotesMd: input.defaultNotesMd,
  };
  let materialized: TaskDomain[] = [];
  const created = await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    const row = await r.routines.insert(insert);
    materialized = await materializeRoutine(ctx, row, { trx });
    return row;
  });
  await fireCreatedHooks(ctx, materialized);
  return lww(baseVersion, 0, routineToDto(created));
}

export async function listRoutines(ctx: ServiceCtx): Promise<RoutineDTO[]> {
  const routines = await ctx.repos.routines.list();
  return routines.map(routineToDto);
}

export async function getRoutine(ctx: ServiceCtx, id: string): Promise<RoutineDetailDTO> {
  const routine = await loadRoutineOr404(ctx, id);
  return { ...routineToDto(routine), stats: await routineStats(ctx, routine) };
}

export async function patchRoutine(
  ctx: ServiceCtx,
  id: string,
  patch: RoutinePatch,
  baseVersion: number | undefined,
): Promise<Mut<RoutineDTO>> {
  const routine = await loadRoutineOr404(ctx, id);
  await assertOwnedRefs(
    ctx,
    {
      spaceId: patch.spaceId ?? null,
      projectId: patch.projectId ?? null,
      channels: channelsFromReminders(patch.reminders),
    },
    routine.spaceId,
  );
  const settings = await ctx.repos.settings.get();
  const now = ctx.clock.now();
  const today = logicalDayOf(now, settings.dayBoundaries, settings.timezone);
  const weekStart = settings.resolvedLocale.weekStart;

  let materialized: TaskDomain[] = [];
  const updated = await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    const patch2: RoutinePatch = { ...patch };
    let scheduleChanged = false;
    if (patch.schedule !== undefined) {
      scheduleChanged = true;
      const newSegments = patch.schedule.map((s) => ({
        ...s,
        effectiveFrom: s.effectiveFrom < today || s.effectiveFrom > today ? today : s.effectiveFrom,
      }));
      patch2.schedule = [...routine.schedule.filter((s) => s.effectiveFrom < today), ...newSegments];
    }
    const row = (await r.routines.update(id, patch2)) ?? routine;

    if (scheduleChanged || hasNonSchedule(patch)) {
      const seg = segmentFor(row.schedule, today);
      const fromPeriodKey =
        seg && seg.mode === 'flexible' ? periodKeyFor(today, seg.rule.period, weekStart) : '~';
      const nowMs = ctx.clock.now();
      await r.tasks.deleteFutureOccurrences(id, today, fromPeriodKey, nowMs);
      if (hasNonSchedule(patch)) {
        await r.tasks.updateFutureOccurrences(id, today, fromPeriodKey, nowMs, nonScheduleRoutinePatch(patch));
      }
      materialized = await materializeRoutine(ctx, row, { trx });
    }
    return row;
  });
  await fireCreatedHooks(ctx, materialized);
  return lww(baseVersion, routine.version, routineToDto(updated ?? routine));
}

export async function archiveRoutine(ctx: ServiceCtx, id: string, baseVersion: number | undefined): Promise<Mut<RoutineDTO>> {
  const routine = await loadRoutineOr404(ctx, id);
  await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    await r.routines.update(id, { archivedAt: ctx.clock.now() });
    const settings = await r.settings.get();
    const today = logicalDayOf(ctx.clock.now(), settings.dayBoundaries, settings.timezone);
    await r.tasks.softDeleteFuture(id, today, '~', ctx.clock.now());
  });
  const updated = (await ctx.repos.routines.find(id)) ?? routine;
  return lww(baseVersion, routine.version, routineToDto(updated));
}

export async function unarchiveRoutine(ctx: ServiceCtx, id: string, baseVersion: number | undefined): Promise<Mut<RoutineDTO>> {
  const routine = await loadRoutineOr404(ctx, id);
  let materialized: TaskDomain[] = [];
  await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    await r.routines.update(id, { archivedAt: null });
    const restored = (await r.routines.find(id)) ?? routine;
    materialized = await materializeRoutine(ctx, restored, { trx });
  });
  await fireCreatedHooks(ctx, materialized);
  const updated = (await ctx.repos.routines.find(id)) ?? routine;
  return lww(baseVersion, routine.version, routineToDto(updated));
}

export async function restoreRoutine(
  ctx: ServiceCtx,
  id: string,
  baseVersion: number | undefined,
): Promise<Mut<RoutineDTO>> {
  const routine = await ctx.repos.routines.findIncludingDeleted(id);
  if (!routine || routine.deletedAt == null) {
    throw new ApiError('not_found', 'Routine not found');
  }
  let materialized: TaskDomain[] = [];
  await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    await r.routines.restore(id);
    const restored = (await r.routines.find(id)) ?? routine;
    if (restored.archivedAt == null) {
      materialized = await materializeRoutine(ctx, restored, { trx });
    }
  });
  await fireCreatedHooks(ctx, materialized);
  const updated = (await ctx.repos.routines.find(id)) ?? routine;
  return lww(baseVersion, routine.version, routineToDto(updated));
}

export async function deleteRoutine(ctx: ServiceCtx, id: string): Promise<{ ok: true }> {
  await loadRoutineOr404(ctx, id);
  await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    await r.tasks.hardDeleteByRoutine(id);
    await r.routines.softDelete(id);
  });
  return { ok: true };
}

export async function previewRoutine(ctx: ServiceCtx, body: { mode: 'fixed' | 'flexible'; rule: unknown }): Promise<RoutinePreviewResponse> {
  const settings = await ctx.repos.settings.get();
  const now = ctx.clock.now();
  const tz = settings.timezone;
  const today = logicalDayOf(now, settings.dayBoundaries, tz);
  const weekStart = settings.resolvedLocale.weekStart;

  const occurrences: RoutinePreviewResponse['occurrences'] = [];
  if (body.mode === 'fixed') {
    const rule = body.rule as Parameters<typeof expandDates>[0];
    const dates = expandDates(rule, today, addDays(today, 3650), weekStart);
    outer: for (const { date, slots } of dates) {
      for (const slot of slots) {
        occurrences.push({ date, start: slot.start, end: slot.end });
        if (occurrences.length >= 10) break outer;
      }
    }
  } else {
    const rule = body.rule as Parameters<typeof expandFlexiblePeriods>[0];
    const periods = expandFlexiblePeriods(rule, today, addDays(today, 400), weekStart);
    for (const p of periods) {
      for (let i = 0; i < rule.count; i++) {
        const w = rule.windows[0];
        const start = w?.start ?? '09:00';
        const end = addMinutes(start, rule.durationMin);
        occurrences.push({ date: p.from, start, end });
        if (occurrences.length >= 10) break;
      }
      if (occurrences.length >= 10) break;
    }
  }

  const weekStartDate = addDays(today, -(((Temporal.PlainDate.from(today).dayOfWeek - weekStart + 7) % 7)));
  const monthDates: string[] = [];
  for (let i = 0; i < 42; i++) monthDates.push(addDays(weekStartDate, i));

  return { occurrences, monthDates };
}

// ---- helpers ----

export async function loadRoutineOr404(ctx: ServiceCtx, id: string): Promise<RoutineDomain> {
  const routine = await ctx.repos.routines.find(id);
  if (!routine) throw new ApiError('not_found', 'Routine not found');
  return routine;
}

export function routineToDto(r: RoutineDomain): RoutineDTO {
  return {
    id: r.id,
    spaceId: r.spaceId,
    projectId: r.projectId,
    title: r.title,
    mode: r.mode,
    schedule: r.schedule,
    estimateMin: r.estimateMin,
    priority: r.priority as RoutineDTO['priority'],
    remindersMode: r.remindersMode,
    reminders: r.reminders,
    noteTemplate: r.noteTemplate,
    defaultNotesMd: r.defaultNotesMd,
    archivedAt: r.archivedAt,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    version: r.version,
  };
}

function hasNonSchedule(patch: RoutinePatch): boolean {
  return (
    patch.title !== undefined ||
    patch.spaceId !== undefined ||
    patch.projectId !== undefined ||
    patch.estimateMin !== undefined ||
    patch.priority !== undefined ||
    patch.remindersMode !== undefined ||
    patch.reminders !== undefined ||
    patch.noteTemplate !== undefined ||
    patch.defaultNotesMd !== undefined
  );
}

function nonScheduleRoutinePatch(patch: RoutinePatch): Parameters<ReturnType<typeof repos>['tasks']['updateFutureOccurrences']>[4] {
  const out: Record<string, unknown> = {};
  if (patch.title !== undefined) out.title = patch.title;
  if (patch.spaceId !== undefined) out.spaceId = patch.spaceId;
  if (patch.projectId !== undefined) out.projectId = patch.projectId;
  if (patch.estimateMin !== undefined) out.estimateMin = patch.estimateMin;
  if (patch.priority !== undefined) out.priority = patch.priority;
  if (patch.remindersMode !== undefined) out.remindersMode = patch.remindersMode;
  if (patch.reminders !== undefined) out.reminders = patch.reminders;
  if (patch.defaultNotesMd !== undefined) out.notesMd = patch.defaultNotesMd;
  return out as Parameters<ReturnType<typeof repos>['tasks']['updateFutureOccurrences']>[4];
}

async function fireCreatedHooks(ctx: ServiceCtx, created: TaskDomain[]): Promise<void> {
  for (const t of created) {
    await itemHooks.onItemChanged(ctx, { ref: { kind: 'task', id: t.id }, oldIntervals: [], newIntervals: [] });
  }
}

function addMinutes(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number);
  const total = ((h ?? 0) * 60 + (m ?? 0) + minutes) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
