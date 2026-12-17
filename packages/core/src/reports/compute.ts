import type {
  BoundarySettings,
  EpochMs,
  EstimationBucketLabel,
  Insight,
  LocalDate,
  PaletteColor,
  ReflectionReason,
  SkipReason,
  SpaceKind,
  TaskStatus,
  TemplateAggregate,
  TemplateField,
  TimeZone,
  WeeklyReportData,
} from '@prime/contracts';
import { adherence, bestStreak, currentStreak } from '../domain/adherence.ts';
import { dayStartInstant, logicalDayOf } from '../time/boundaries.ts';
import { addDays, weekdayOf } from '../time/helpers.ts';

export const ESTIMATION_BUCKETS: EstimationBucketLabel[] = ['<0.5', '0.5-0.8', '0.8-1.2', '1.2-1.5', '>1.5'];

const EARLY_REASONS: ReflectionReason[] = ['productive', 'overestimated', 'cut_short'];
const LATE_REASONS: ReflectionReason[] = ['underestimated', 'distracted', 'scope_grew'];

/** Structural task shape accepted by report computation (subset of TaskDTO). */
export type CountedTaskLike = {
  id: string;
  spaceId: string;
  projectId: string | null;
  title: string;
  status: TaskStatus;
  startAt: EpochMs | null;
  endAt: EpochMs | null;
  deadlineAt: EpochMs | null;
  estimateMin: number;
  routineId: string | null;
  reflectionReason: ReflectionReason | SkipReason | null;
  finishedAt: EpochMs | null;
  actualDurationMin: number | null;
  missedAt: EpochMs | null;
  /** End of the flexible period for an unplaced flexible occurrence (counted set 2). */
  periodEndAt?: EpochMs | null;
  templateValues: Record<string, unknown>;
};

export type RoutineOccurrence = { status: TaskStatus; skipReason?: SkipReason | null; at: EpochMs };

export type RoutineReportInput = {
  id: string;
  title: string;
  mode: 'fixed' | 'flexible';
  noteTemplate: TemplateField[];
  /** All-time occurrence history, chronological; used for streaks + week adherence. */
  occurrences: RoutineOccurrence[];
};

export type ReportSpaceInput = {
  id: string;
  name: string;
  color: PaletteColor;
  kind: SpaceKind;
  weeklyTargetMin: number | null;
};

export type ReportProjectInput = {
  id: string;
  spaceId: string;
  name: string;
  color: PaletteColor;
  weeklyTargetMin: number | null;
};

export type ReportTimeEntryLike = { taskId: string; startAt: EpochMs; endAt: EpochMs | null };

export type CountedSetInput = {
  from: EpochMs;
  to: EpochMs;
  now: EpochMs;
  partial: boolean;
};

export type ComputeWeeklyReportInput = CountedSetInput & {
  weekStartDate: LocalDate;
  tz: TimeZone;
  settings: { dayBoundaries: BoundarySettings };
  tasks: CountedTaskLike[];
  routines: RoutineReportInput[];
  spaces: ReportSpaceInput[];
  projects: ReportProjectInput[];
  timeEntries: ReportTimeEntryLike[];
  /** Rescheduled activity entries (may span beyond the week; filtered to `from..to`). */
  activity: Array<{ at: EpochMs }>;
  previous: WeeklyReportData | null;
};

function r2(x: number): number {
  return Math.round(x * 100) / 100;
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

/** Build the counted set plus the not_needed count of excluded skips. */
export function countedSet(input: CountedSetInput, tasks: CountedTaskLike[]): { counted: CountedTaskLike[]; notNeeded: number } {
  const { from, to, now, partial } = input;
  const inWindow = (x: EpochMs): boolean => x >= from && x < to && (!partial || x < now);
  const relevant = (t: CountedTaskLike): boolean => {
    if (t.startAt != null) return inWindow(t.startAt);
    if (t.routineId != null) {
      if (t.periodEndAt == null) return false;
      return (t.periodEndAt >= from && t.periodEndAt < to) || (partial && t.periodEndAt > now);
    }
    if (t.status !== 'unscheduled' && t.status !== 'skipped') return false;
    if (t.deadlineAt == null) return false;
    return inWindow(t.deadlineAt);
  };
  const counted: CountedTaskLike[] = [];
  let notNeeded = 0;
  for (const t of tasks) {
    if (!relevant(t)) continue;
    if (t.status === 'skipped' && t.reflectionReason === 'not_needed') {
      notNeeded++;
    } else {
      counted.push(t);
    }
  }
  return { counted, notNeeded };
}

export function plannedMin(t: CountedTaskLike): number {
  if (t.startAt != null && t.endAt != null) return Math.round((t.endAt - t.startAt) / 60000);
  return t.estimateMin;
}

function ratioOf(planned: number, actual: number): number {
  if (planned > 0) return actual / planned;
  return actual > 0 ? 100 : 0;
}

export function computeWeeklyReport(input: ComputeWeeklyReportInput): WeeklyReportData {
  const { from, to, now } = input;
  const { counted, notNeeded } = countedSet(input, input.tasks);

  const timeEntryMin = new Map<string, number>();
  for (const e of input.timeEntries) {
    if (e.endAt == null) continue;
    timeEntryMin.set(e.taskId, (timeEntryMin.get(e.taskId) ?? 0) + Math.round((e.endAt - e.startAt) / 60000));
  }
  const actualMinOf = (t: CountedTaskLike): number => {
    if (t.actualDurationMin != null) return t.actualDurationMin;
    const fromEntries = timeEntryMin.get(t.id);
    if (fromEntries != null) return fromEntries;
    return plannedMin(t);
  };

  const done = counted.filter((c) => c.status === 'done');
  const skipped = counted.filter((c) => c.status === 'skipped');
  const missed = counted.filter((c) => c.status !== 'done' && c.status !== 'skipped');

  const plannedCounted = counted.reduce((s, c) => s + plannedMin(c), 0);
  const plannedDone = done.reduce((s, c) => s + plannedMin(c), 0);
  const actualDone = done.reduce((s, c) => s + actualMinOf(c), 0);
  const completionTime = plannedCounted > 0 ? r2(plannedDone / plannedCounted) : 0;
  const completionCount = counted.length > 0 ? r2(done.length / counted.length) : 0;
  const deltaPts = input.previous != null ? r2(completionTime - input.previous.headline.completionTime) : null;

  const bySpace = input.spaces.map((space) => {
    const sTasks = counted.filter((c) => c.spaceId === space.id);
    const sDone = done.filter((d) => d.spaceId === space.id);
    const planned = sTasks.reduce((sum, c) => sum + plannedMin(c), 0);
    const actual = sDone.reduce((sum, d) => sum + actualMinOf(d), 0);
    const donePlanned = sDone.reduce((sum, d) => sum + plannedMin(d), 0);
    const completion = planned > 0 ? r2(donePlanned / planned) : null;
    const projects = input.projects
      .filter((p) => p.spaceId === space.id)
      .map((project) => {
        const pTasks = counted.filter((c) => c.projectId === project.id);
        const pDone = done.filter((d) => d.projectId === project.id);
        const pPlanned = pTasks.reduce((sum, c) => sum + plannedMin(c), 0);
        const pActual = pDone.reduce((sum, d) => sum + actualMinOf(d), 0);
        const pDonePlanned = pDone.reduce((sum, d) => sum + plannedMin(d), 0);
        return {
          projectId: project.id,
          name: project.name,
          color: project.color,
          planned: pPlanned,
          actual: pActual,
          target: project.weeklyTargetMin,
          completion: pPlanned > 0 ? r2(pDonePlanned / pPlanned) : null,
        };
      });
    return {
      spaceId: space.id,
      name: space.name,
      color: space.color,
      planned,
      actual,
      target: space.weeklyTargetMin,
      completion,
      projects,
    };
  });

  const ratios = done.map((d) => {
    const planned = plannedMin(d);
    const actual = actualMinOf(d);
    return { taskId: d.id, title: d.title, ratio: ratioOf(planned, actual), plannedMin: planned, actualMin: actual };
  });
  const bucket = (r: number): EstimationBucketLabel => {
    if (r < 0.5) return '<0.5';
    if (r < 0.8) return '0.5-0.8';
    if (r <= 1.2) return '0.8-1.2';
    if (r <= 1.5) return '1.2-1.5';
    return '>1.5';
  };
  const buckets = ESTIMATION_BUCKETS.map((label) => ({ label, count: ratios.filter((r) => bucket(r.ratio) === label).length }));
  const topUnder = ratios.filter((r) => r.ratio > 1.2).sort((a, b) => b.ratio - a.ratio).slice(0, 5);
  const topOver = ratios.filter((r) => r.ratio < 0.8).sort((a, b) => a.ratio - b.ratio).slice(0, 5);

  const early: Record<string, number> = {};
  const late: Record<string, number> = {};
  const skippedRef: Record<string, number> = {};
  for (const d of done) {
    const r = d.reflectionReason;
    if (r == null) continue;
    if (EARLY_REASONS.includes(r as ReflectionReason)) early[r] = (early[r] ?? 0) + 1;
    else if (LATE_REASONS.includes(r as ReflectionReason)) late[r] = (late[r] ?? 0) + 1;
  }
  for (const s of skipped) {
    if (s.reflectionReason != null) skippedRef[s.reflectionReason] = (skippedRef[s.reflectionReason] ?? 0) + 1;
  }

  const routines = input.routines.map((rt) => {
    const weekOcc = rt.occurrences.filter((o) => o.at >= from && o.at < to && o.at < now);
    const weekAdh = adherence(weekOcc);
    return {
      routineId: rt.id,
      title: rt.title,
      adherence: weekAdh == null ? null : r2(weekAdh),
      currentStreak: currentStreak(rt.occurrences),
      bestStreak: bestStreak(rt.occurrences),
    };
  });

  const templates: TemplateAggregate[] = [];
  for (const rt of input.routines) {
    const rtDone = done.filter((d) => d.routineId === rt.id);
    for (const field of rt.noteTemplate) templates.push(aggregateField(field, rtDone));
  }

  const heatmap = buildHeatmap(done, input);

  const missedList = missed
    .map((m) => ({
      taskId: m.id,
      title: m.title,
      missedAt: m.missedAt ?? m.endAt ?? m.deadlineAt ?? to,
      routineId: m.routineId,
    }))
    .sort((a, b) => a.missedAt - b.missedAt);

  const rescheduledCount = input.activity.filter((a) => a.at >= from && a.at < to).length;

  const insights = buildInsights(input, counted, done, skipped, heatmap, deltaPts, routines);

  return {
    headline: {
      completionTime,
      completionCount,
      plannedMin: plannedCounted,
      actualMin: actualDone,
      deltaPts,
      counts: { done: done.length, skipped: skipped.length, notNeeded, missed: missed.length },
    },
    bySpace,
    estimation: { buckets, topUnder, topOver },
    reflections: { early, late, skipped: skippedRef },
    routines,
    templates,
    heatmap,
    missedList,
    rescheduledCount,
    insights,
  };
}

function buildHeatmap(done: CountedTaskLike[], input: ComputeWeeklyReportInput): number[] {
  const heatmap = new Array<number>(168).fill(0);
  const weekStart = weekdayOf(input.weekStartDate);
  const weekEnd = addDays(input.weekStartDate, 6);
  const HOUR_MS = 3600000;
  for (const d of done) {
    const anchor = d.finishedAt ?? d.startAt;
    if (anchor == null) continue;
    const lday = logicalDayOf(anchor, input.settings.dayBoundaries, input.tz);
    if (lday < input.weekStartDate || lday > weekEnd) continue;
    const minutes = actualMinutes(d, input);
    if (minutes <= 0) continue;
    // Work window: finished tasks worked up to the finish moment; otherwise
    // the block from startAt forward. Clipped to the logical day.
    const from = d.finishedAt != null && d.startAt != null ? Math.min(d.startAt, d.finishedAt) : anchor;
    const to = d.finishedAt != null && d.startAt != null ? d.finishedAt : anchor + minutes * 60000;
    const dayStart = dayStartInstant(lday, input.settings.dayBoundaries, input.tz);
    const dayEnd = dayStartInstant(addDays(lday, 1), input.settings.dayBoundaries, input.tz);
    const a = Math.max(from, dayStart);
    const b = Math.min(to, dayEnd);
    if (a >= b) continue;
    const row = (weekdayOf(lday) - weekStart + 7) % 7;
    const spanMin = (b - a) / 60000;
    // Spread the actual minutes across the wall-clock hours they cover.
    let cur = a;
    while (cur < b) {
      const bucket = Math.floor((cur - dayStart) / HOUR_MS);
      const bucketStart = Math.max(cur, dayStart + bucket * HOUR_MS);
      const bucketEnd = Math.min(b, dayStart + (bucket + 1) * HOUR_MS);
      if (bucketEnd <= bucketStart) break;
      const hour = Temporal.Instant.fromEpochMilliseconds(bucketStart).toZonedDateTimeISO(input.tz).hour;
      const share = Math.round(((bucketEnd - bucketStart) / 60000) * (minutes / spanMin));
      heatmap[row * 24 + hour] = (heatmap[row * 24 + hour] ?? 0) + share;
      cur = bucketEnd;
    }
  }
  return heatmap;
}

function actualMinutes(d: CountedTaskLike, input: ComputeWeeklyReportInput): number {
  if (d.actualDurationMin != null) return d.actualDurationMin;
  const sum = input.timeEntries
    .filter((e) => e.taskId === d.id && e.endAt != null)
    .reduce((s, e) => s + Math.round(((e.endAt as number) - e.startAt) / 60000), 0);
  return sum > 0 ? sum : plannedMin(d);
}

function aggregateField(field: TemplateField, tasks: CountedTaskLike[]): TemplateAggregate {
  const values = tasks.map((t) => t.templateValues[field.id]);
  switch (field.type) {
    case 'text': {
      const seen: string[] = [];
      for (const v of values) {
        if (typeof v === 'string' && !seen.includes(v)) seen.push(v);
        if (seen.length >= 20) break;
      }
      return { fieldId: field.id, label: field.label, type: 'text', values: seen };
    }
    case 'long_text':
      return {
        fieldId: field.id,
        label: field.label,
        type: 'long_text',
        count: values.filter((v) => typeof v === 'string' && v.trim() !== '').length,
      };
    case 'number': {
      const nums = values.filter((v): v is number => typeof v === 'number');
      const sum = nums.reduce((a, b) => a + b, 0);
      return { fieldId: field.id, label: field.label, type: 'number', sum, avg: nums.length > 0 ? round1(sum / nums.length) : 0, unit: field.unit ?? null };
    }
    case 'select': {
      const counts = countStrings(values);
      return { fieldId: field.id, label: field.label, type: 'select', counts: toCountEntries(counts) };
    }
    case 'multi_select': {
      const counts = countMulti(values);
      return { fieldId: field.id, label: field.label, type: 'multi_select', counts: toCountEntries(counts) };
    }
    case 'checkbox': {
      let trueCount = 0;
      let total = 0;
      for (const v of values) {
        if (typeof v === 'boolean') {
          total++;
          if (v) trueCount++;
        }
      }
      return { fieldId: field.id, label: field.label, type: 'checkbox', trueCount, total };
    }
    case 'rating': {
      const nums = values.filter((v): v is number => typeof v === 'number');
      const avg = nums.length > 0 ? round1(nums.reduce((a, b) => a + b, 0) / nums.length) : 0;
      return { fieldId: field.id, label: field.label, type: 'rating', avg };
    }
    case 'duration': {
      const nums = values.filter((v): v is number => typeof v === 'number');
      return { fieldId: field.id, label: field.label, type: 'duration', sumMin: nums.reduce((a, b) => a + b, 0) };
    }
  }
}

function countStrings(values: unknown[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const v of values) if (typeof v === 'string') counts[v] = (counts[v] ?? 0) + 1;
  return counts;
}

function countMulti(values: unknown[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const v of values) {
    if (Array.isArray(v)) for (const x of v) if (typeof x === 'string') counts[x] = (counts[x] ?? 0) + 1;
  }
  return counts;
}

function toCountEntries(counts: Record<string, number>): Array<{ value: string; count: number }> {
  return Object.entries(counts).map(([value, count]) => ({ value, count }));
}

function median(sorted: number[]): number {
  const n = sorted.length;
  if (n === 0) return 0;
  const mid = Math.floor(n / 2);
  return n % 2 ? (sorted[mid] as number) : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

function buildInsights(
  input: ComputeWeeklyReportInput,
  counted: CountedTaskLike[],
  done: CountedTaskLike[],
  skipped: CountedTaskLike[],
  heatmap: number[],
  deltaPts: number | null,
  routines: WeeklyReportData['routines'],
): Insight[] {
  const out: Insight[] = [];
  const push = (i: Insight): void => {
    if (out.length < 5) out.push(i);
  };

  // Rule 1: median ratio ≥1.25 / ≤0.8 per space/project with ≥5 done.
  const groups: Array<{ name: string; items: CountedTaskLike[] }> = [];
  for (const s of input.spaces) groups.push({ name: s.name, items: done.filter((d) => d.spaceId === s.id) });
  for (const p of input.projects) groups.push({ name: p.name, items: done.filter((d) => d.projectId === p.id) });
  for (const g of groups) {
    if (g.items.length < 5) continue;
    const ratios = g.items
      .map((d) => ratioOf(plannedMin(d), actualMinutes(d, input)))
      .sort((a, b) => a - b);
    const med = median(ratios);
    if (med >= 1.25) push({ code: 'underestimate', params: { space: g.name }, basedOn: g.items.length });
    else if (med <= 0.8) push({ code: 'overestimate', params: { space: g.name }, basedOn: g.items.length });
  }

  // Rule 2: a skip reason used ≥3 times.
  const skipCounts: Record<string, number> = {};
  for (const s of skipped) {
    if (s.reflectionReason != null) skipCounts[s.reflectionReason] = (skipCounts[s.reflectionReason] ?? 0) + 1;
  }
  const top = Object.entries(skipCounts).sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] >= 3) push({ code: 'top_skip_reason', params: { reason: top[0] }, basedOn: top[1] });

  // Rule 3: actual <80% or >120% of a set target.
  const targetUnits = [
    ...input.spaces.map((s) => ({ name: s.name, actual: sumActual(s.id, null, counted, input), target: s.weeklyTargetMin })),
    ...input.projects.map((p) => ({ name: p.name, actual: sumActual(null, p.id, counted, input), target: p.weeklyTargetMin })),
  ];
  for (const u of targetUnits) {
    if (u.target == null) continue;
    if (u.actual < 0.8 * u.target || u.actual > 1.2 * u.target) {
      const pct = Math.round((u.actual / u.target) * 100);
      push({ code: 'target_gap', params: { space: u.name, actual: u.actual, target: u.target, pct }, basedOn: u.name });
    }
  }

  // Rule 4: adherence fell ≥20 pts vs previous week with ≥3 week occurrences.
  for (const rt of routines) {
    if (rt.adherence == null) continue;
    const prev = input.previous?.routines.find((p) => p.routineId === rt.routineId);
    if (prev == null || prev.adherence == null) continue;
    const occCount = input.routines
      .find((r) => r.id === rt.routineId)
      ?.occurrences.filter((o) => o.at >= input.from && o.at < input.to && o.at < input.now).length ?? 0;
    if (prev.adherence - rt.adherence >= 0.2 && occCount >= 3) {
      push({ code: 'routine_drop', params: { routine: rt.title }, basedOn: occCount });
    }
  }

  // Rule 5: a 2-hour window holds ≥30% of done minutes with ≥5 done tasks.
  if (done.length >= 5) {
    const total = heatmap.reduce((a, b) => a + b, 0);
    let bestWindow = 0;
    let bestHour = -1;
    for (let row = 0; row < 7; row++) {
      for (let h = 0; h < 23; h++) {
        const sum = (heatmap[row * 24 + h] ?? 0) + (heatmap[row * 24 + h + 1] ?? 0);
        if (sum > bestWindow) {
          bestWindow = sum;
          bestHour = h;
        }
      }
    }
    if (total > 0 && bestWindow >= 0.3 * total && bestHour >= 0) {
      push({ code: 'best_hours', params: { hourStart: bestHour }, basedOn: done.length });
    }
  }

  // Rule 6: |deltaPts| ≥ 10 points.
  if (deltaPts != null && Math.abs(deltaPts) >= 0.1) {
    push({ code: 'completion_change', params: { delta: Math.round(deltaPts * 100) }, basedOn: counted.length });
  }

  return out;
}

function sumActual(spaceId: string | null, projectId: string | null, counted: CountedTaskLike[], input: ComputeWeeklyReportInput): number {
  let sum = 0;
  for (const c of counted) {
    if (c.status !== 'done') continue;
    if (spaceId != null && c.spaceId !== spaceId) continue;
    if (projectId != null && c.projectId !== projectId) continue;
    sum += actualMinutes(c, input);
  }
  return sum;
}