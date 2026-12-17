import type {
  Interval,
  LocalDate,
  Priority,
  SoftBlock,
  SuggestedSlot,
  TimeZone,
  UnfitReason,
  UserSettings,
  Weekday,
} from '@prime/contracts';
import {
  addDays,
  dayEndInstant,
  dayStartInstant,
  logicalDayOf,
  nightIntervals,
  startOfLocalDate,
  toInstant,
  toLocal,
  weekOf,
  weekdayOf,
} from '@prime/core/time';
import { expandDates, periodKeyFor, segmentFor } from '@prime/core/recurrence';
import {
  buildProductivity,
  expandBlocks,
  expandBlockIntervals,
  suggest,
  type DoneActual,
  type PlanItem,
  type PreferredWindow,
  type SuggestInput,
  type SuggestTask,
  type TargetDeficit,
} from '@prime/core/scheduling';
import { clipInterval, overlapLen } from '@prime/core/scheduling';
import type { EventDomain } from '../../repos/events.ts';
import type { TaskDomain } from '../../repos/tasks.ts';
import { schedulingQueries } from '../../repos/schedulingQueries.ts';
import type { ServiceCtx } from '../context.ts';

const DAY_MS = 24 * 3600 * 1000;

// ---------------------------------------------------------------------------
// SuggestInput assembly
// ---------------------------------------------------------------------------

export interface BusyOptions {
  /** The task being suggested/rescheduled — its own interval is not busy. */
  excludeTaskId?: string;
}

/** Busy intervals: scheduled/in-progress/done tasks + timed busy events (+ hidden spaces if hiddenAsBusy). */
export async function collectBusy(
  ctx: ServiceCtx,
  range: Interval,
  settings: UserSettings,
  opts: BusyOptions = {},
): Promise<Interval[]> {
  const spaces = await ctx.repos.spaces.list();
  const hidden = new Set(spaces.filter((sp) => !sp.visible && sp.archivedAt == null).map((sp) => sp.id));
  const includeHidden = settings.hiddenAsBusy;
  const tz = settings.timezone;
  const out: Interval[] = [];

  const taskRows = await schedulingQueries(ctx).busyTasks(range);
  for (const t of taskRows) {
    if (t.id === opts.excludeTaskId) continue;
    if (!includeHidden && hidden.has(t.spaceId)) continue;
    if (t.startAt == null || t.endAt == null) continue;
    out.push({ from: t.startAt, to: t.endAt });
  }

  const cancelled = await schedulingQueries(ctx).cancelledOccurrences();
  const weekStart = settings.resolvedLocale.weekStart ?? 1;
  const events = await ctx.repos.events.list();
  for (const e of events) {
    if (e.deletedAt != null) continue;
    if (!includeHidden && hidden.has(e.spaceId)) continue;
    out.push(...eventBusyIntervals(e, range, tz, weekStart, cancelled));
  }
  return out;
}

/**
 * Busy intervals of one event within the range. Only timed (non-all-day) events
 * with `busy=1` block timed slots; floating events resolve in the
 * viewer's TZ; cancelled recurring occurrences are skipped.
 */
export function eventBusyIntervals(
  e: EventDomain,
  range: Interval,
  tz: TimeZone,
  weekStart: Weekday,
  cancelled: Map<string, Set<string>>,
): Interval[] {
  if (e.allDay || !e.busy) return [];
  if (e.recurrence) {
    const fromDate = toLocal(range.from, tz).date;
    const toDate = toLocal(range.to - 1, tz).date;
    const out: Interval[] = [];
    for (const occ of expandDates(e.recurrence, fromDate, toDate, weekStart)) {
      if (cancelled.get(e.id)?.has(occ.date)) continue;
      const iv = recurringInterval(e, occ.date, tz);
      if (!iv) continue;
      const clipped = clipInterval(iv, range.from, range.to);
      if (clipped) out.push(clipped);
    }
    return out;
  }
  const iv = singleInterval(e, tz);
  if (!iv || overlapLen(iv, range) <= 0) return [];
  const clipped = clipInterval(iv, range.from, range.to);
  return clipped ? [clipped] : [];
}

function singleInterval(e: EventDomain, tz: TimeZone): Interval | null {
  if (e.allDay) return null;
  if (!e.floating && e.startAt != null && e.endAt != null) return { from: e.startAt, to: e.endAt };
  if (e.floating && e.startLocal != null && e.endLocal != null) {
    return resolveLocalOnDate(e.startLocal, e.endLocal, e.startLocal.slice(0, 10) as LocalDate, tz);
  }
  return null;
}

function recurringInterval(e: EventDomain, date: LocalDate, tz: TimeZone): Interval | null {
  if (!e.floating && e.startAt != null && e.endAt != null) {
    const local = toLocal(e.startAt, e.tz);
    const from = toInstant(date, local.time, e.tz);
    return { from, to: from + (e.endAt - e.startAt) };
  }
  if (e.floating && e.startLocal != null && e.endLocal != null) {
    return resolveLocalOnDate(e.startLocal, e.endLocal, date, tz);
  }
  return null;
}

function resolveLocalOnDate(startLocal: string, endLocal: string, date: LocalDate, tz: TimeZone): Interval | null {
  const from = toInstant(date, timeOf(startLocal), tz);
  let to = toInstant(date, timeOf(endLocal), tz);
  if (to <= from) to = toInstant(addDays(date, 1), timeOf(endLocal), tz);
  return { from, to };
}

function timeOf(localDateTime: string): string {
  const t = localDateTime.split('T')[1];
  return t ?? '00:00';
}

/** hardBlocks = night + non-suppressed explicit blocks; softBlocks = non-suppressed learned. */
export async function collectBlocks(
  ctx: ServiceCtx,
  range: Interval,
  tz: TimeZone,
  settings: UserSettings,
): Promise<{ hardBlocks: Interval[]; softBlocks: SoftBlock[] }> {
  const blocks = await ctx.repos.blocks.list();
  const explicit = blocks.filter((b) => b.kind === 'explicit' && !b.suppressed);
  const learned = blocks.filter((b) => b.kind === 'learned' && !b.suppressed);
  const night = nightIntervals(range.from, range.to, settings.dayBoundaries, tz);
  const hardBlocks = [...night, ...expandBlockIntervals(explicit, range.from, range.to, tz)];
  const softBlocks = expandBlocks(learned, range.from, range.to, tz).map((e) => ({
    interval: e.interval,
    confidence: e.confidence ?? 0.5,
    name: e.name ?? 'Break?',
  }));
  return { hardBlocks, softBlocks };
}

/** 7×96 productivity for one space (last 8 weeks of done actuals). */
export async function buildSpaceProductivity(
  ctx: ServiceCtx,
  spaceId: string,
  now: number,
  tz: TimeZone,
  settings: UserSettings,
): Promise<number[]> {
  const done = await schedulingQueries(ctx).doneActuals(historyWindowFrom(now, tz, settings));
  return buildProductivity(done, spaceId, now, tz, settings.dayBoundaries).matrix;
}

/** 7×96 productivity aggregated over all the user's spaces (context endpoint). */
export async function buildOverallProductivity(
  ctx: ServiceCtx,
  now: number,
  tz: TimeZone,
  settings: UserSettings,
): Promise<number[]> {
  const done = await schedulingQueries(ctx).doneActuals(historyWindowFrom(now, tz, settings));
  return aggregateProductivity(done, now, tz, settings);
}

function historyWindowFrom(now: number, tz: TimeZone, settings: UserSettings): number {
  const s = settings.dayBoundaries;
  const weekStartMs = weekOf(now, s, tz, 1).from;
  return weekStartMs - 8 * 7 * DAY_MS;
}

/** Same bin-walk as core buildProductivity but without the per-space filter. */
function aggregateProductivity(done: DoneActual[], now: number, tz: TimeZone, settings: UserSettings): number[] {
  const matrix: number[] = new Array(672).fill(0);
  const s = settings.dayBoundaries;
  const weekStartMs = weekOf(now, s, tz, 1).from;
  const windowFrom = weekStartMs - 8 * 7 * DAY_MS;
  const windowTo = now;
  for (const task of done) {
    const a = Math.max(task.actualStart, windowFrom);
    const b = Math.min(task.actualEnd, windowTo);
    if (a >= b) continue;
    const startDay = startOfLocalDate(localDateOf(a, tz), tz);
    const endDay = startOfLocalDate(localDateOf(b - 1, tz), tz);
    for (let cur = startDay; cur <= endDay; cur += DAY_MS) {
      const weekdayIndex = weekdayOf(localDateOf(cur, tz)) - 1;
      addMinutes(matrix, weekdayIndex, cur, a, b);
    }
  }
  let max = 0;
  for (const v of matrix) max = Math.max(max, v);
  if (max > 0) {
    for (let i = 0; i < matrix.length; i++) matrix[i] = (matrix[i] as number) / max;
  }
  return matrix;
}

function addMinutes(matrix: number[], weekdayIndex: number, dayStart: number, a: number, b: number): void {
  const lo = Math.max(a, dayStart);
  const hi = Math.min(b, dayStart + DAY_MS);
  if (lo >= hi) return;
  let cur = lo;
  while (cur < hi) {
    const bin = Math.floor((cur - dayStart) / (15 * 60000));
    if (bin >= 96) break;
    const binEnd = dayStart + (bin + 1) * (15 * 60000);
    const end = Math.min(hi, binEnd);
    if (end > cur) {
      const idx = weekdayIndex * 96 + bin;
      matrix[idx] = (matrix[idx] as number) + (end - cur) / 60000;
    }
    cur = Math.max(binEnd, cur);
  }
}

function localDateOf(t: number, tz: TimeZone): string {
  return Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz).toPlainDate().toString();
}

/** `target − planned ≥ 60m` for the task's space (reason chip). */
export async function computeTargetDeficit(
  ctx: ServiceCtx,
  task: TaskDomain,
  now: number,
  tz: TimeZone,
  settings: UserSettings,
  weekStart: Weekday,
): Promise<TargetDeficit | null> {
  const space = await ctx.repos.spaces.find(task.spaceId);
  if (!space || space.weeklyTargetMin == null) return null;
  const wk = weekOf(now, settings.dayBoundaries, tz, weekStart);
  const planned = await schedulingQueries(ctx).sumPlannedMin(task.spaceId, { from: wk.from, to: wk.to });
  const deficitMin = space.weeklyTargetMin - planned;
  return deficitMin >= 60 ? { name: space.name, deficitMin } : null;
}

/** Placed occurrences of the same flexible routine (minGap siblings). */
export async function collectSiblings(ctx: ServiceCtx, routineId: string, range: Interval): Promise<Interval[]> {
  return schedulingQueries(ctx).scheduledByRoutine(routineId, range);
}

async function flexibleMetaForTask(
  ctx: ServiceCtx,
  task: TaskDomain,
  today: LocalDate,
): Promise<{ windows: PreferredWindow[]; minGapDays: number } | null> {
  if (task.routineId == null || task.periodKey == null) return null;
  const routine = await ctx.repos.routines.find(task.routineId);
  if (!routine) return null;
  const seg = segmentFor(routine.schedule, today);
  if (!seg || seg.mode !== 'flexible') return null;
  return { windows: seg.rule.windows, minGapDays: seg.rule.minGapDays };
}

export interface SuggestOptions {
  allowAfterDeadline?: boolean;
}

/** Assemble SuggestInput for one task and run the core suggestor. */
export async function suggestForTask(
  ctx: ServiceCtx,
  task: TaskDomain,
  opts: SuggestOptions = {},
): Promise<{ slots: SuggestedSlot[]; reasonIfEmpty: UnfitReason | null }> {
  const settings = await ctx.repos.settings.get();
  const tz = settings.timezone;
  const s = settings.dayBoundaries;
  const now = ctx.clock.now();
  const today = logicalDayOf(now, s, tz);
  const weekStart = settings.resolvedLocale.weekStart ?? 1;
  const range: Interval = { from: Math.max(now, dayStartInstant(today, s, tz)), to: dayStartInstant(addDays(today, 7), s, tz) };
  const flex = task.routineId != null && task.periodKey != null ? await flexibleMetaForTask(ctx, task, today) : null;

  const [busy, { hardBlocks, softBlocks }, productivity, targetDeficit, siblings, rejections] = await Promise.all([
    collectBusy(ctx, range, settings, { excludeTaskId: task.id }),
    collectBlocks(ctx, range, tz, settings),
    buildSpaceProductivity(ctx, task.spaceId, now, tz, settings),
    computeTargetDeficit(ctx, task, now, tz, settings, weekStart),
    task.routineId != null ? collectSiblings(ctx, task.routineId, range) : Promise.resolve([] as Interval[]),
    collectRejections(ctx, range),
  ]);

  const sugTask: SuggestTask = {
    id: task.id,
    durationMin: task.estimateMin,
    ...(task.deadlineAt != null ? { deadlineAt: task.deadlineAt } : {}),
    priority: task.priority as Priority,
    spaceId: task.spaceId,
    ...(task.projectId != null ? { projectId: task.projectId } : {}),
    ...(flex ? { preferredWindows: flex.windows, routineId: task.routineId ?? undefined, periodKey: task.periodKey ?? undefined, minGapDays: flex.minGapDays } : {}),
  };

  const input: SuggestInput = {
    now,
    tz,
    settings,
    task: sugTask,
    range,
    busy,
    hardBlocks,
    softBlocks,
    exclusions: rejections,
    productivity,
    siblingOccurrences: siblings,
    ...(opts.allowAfterDeadline != null ? { allowAfterDeadline: opts.allowAfterDeadline } : {}),
    targetDeficit,
  };
  return suggest(input);
}

// ---------------------------------------------------------------------------
// Plan day/week item collection
// ---------------------------------------------------------------------------

function backlogTask(t: TaskDomain): SuggestTask {
  return {
    id: t.id,
    durationMin: t.estimateMin,
    ...(t.deadlineAt != null ? { deadlineAt: t.deadlineAt } : {}),
    priority: t.priority as Priority,
    spaceId: t.spaceId,
    ...(t.projectId != null ? { projectId: t.projectId } : {}),
  };
}

/** Unscheduled non-routine backlog + current-period unplaced flexible occurrences. */
export async function collectPlanItems(
  ctx: ServiceCtx,
  scope: 'day' | 'week',
): Promise<{ items: PlanItem[]; range: Interval; settings: UserSettings; tz: TimeZone; now: number }> {
  const settings = await ctx.repos.settings.get();
  const tz = settings.timezone;
  const s = settings.dayBoundaries;
  const now = ctx.clock.now();
  const weekStart = settings.resolvedLocale.weekStart ?? 1;
  const today = logicalDayOf(now, s, tz);
  const range: Interval = {
    from: Math.max(now, dayStartInstant(today, s, tz)),
    to: scope === 'week' ? weekOf(now, s, tz, weekStart).to : dayEndInstant(today, s, tz),
  };

  const all = await ctx.repos.tasks.list();
  const flexRoutines = await schedulingQueries(ctx).flexibleRoutines();
  const flexByRoutine = new Map(flexRoutines.map((r) => [r.id, r]));

  const deficits = new Map<string, TargetDeficit>();
  for (const sp of await ctx.repos.spaces.list()) {
    if (sp.weeklyTargetMin == null) continue;
    const wk = weekOf(now, s, tz, weekStart);
    const planned = await schedulingQueries(ctx).sumPlannedMin(sp.id, { from: wk.from, to: wk.to });
    const deficitMin = sp.weeklyTargetMin - planned;
    if (deficitMin >= 60) deficits.set(sp.id, { name: sp.name, deficitMin });
  }

  const items: PlanItem[] = [];
  for (const t of all) {
    if (t.deletedAt != null || t.status !== 'unscheduled') continue;
    if (t.routineId == null) {
      items.push({ id: t.id, task: backlogTask(t), createdAt: t.createdAt, targetDeficit: deficits.get(t.spaceId) ?? null });
      continue;
    }
    const routine = flexByRoutine.get(t.routineId);
    if (!routine) continue;
    const seg = segmentFor(routine.schedule, today);
    if (!seg || seg.mode !== 'flexible') continue;
    if (t.periodKey !== periodKeyFor(today, seg.rule.period, weekStart)) continue;
    items.push({
      id: t.id,
      task: {
        id: t.id,
        durationMin: t.estimateMin,
        priority: t.priority as Priority,
        spaceId: t.spaceId,
        ...(t.projectId != null ? { projectId: t.projectId } : {}),
        preferredWindows: seg.rule.windows,
        routineId: t.routineId,
        periodKey: t.periodKey,
        minGapDays: seg.rule.minGapDays,
      },
      createdAt: t.createdAt,
      targetDeficit: deficits.get(t.spaceId) ?? null,
    });
  }
  return { items, range, settings, tz, now };
}

/** Persisted "never here" rejections clipped to the range (context endpoint). */
export async function collectRejections(ctx: ServiceCtx, range: Interval): Promise<Interval[]> {
  const rows = await ctx.repos.suggestionRejections.list();
  const out: Interval[] = [];
  for (const r of rows) {
    const iv: Interval = { from: r.startAt, to: r.endAt };
    if (overlapLen(iv, range) <= 0) continue;
    const clipped = clipInterval(iv, range.from, range.to);
    if (clipped) out.push(clipped);
  }
  return out;
}
