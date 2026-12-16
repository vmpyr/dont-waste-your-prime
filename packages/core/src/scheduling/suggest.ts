import type {
  EpochMs,
  Interval,
  LocalTime,
  Priority,
  Quality,
  ReasonChip,
  SoftBlock,
  SuggestedSlot,
  TimeZone,
  UnfitReason,
  UserSettings,
  Weekday,
} from '@prime/contracts';
import { addDays, ceilTo, diffDays, toInstant, toLocal, weekdayOf } from '../time/helpers.ts';
import { dayZoneIntervals, logicalDayOf, nightIntervals } from '../time/boundaries.ts';
import { expandInterval, maxSpan, mergeIntervals, overlapFraction, overlapLen, overlaps, subtractIntervals } from './intervals.ts';

export type PreferredWindow = { weekdays: Weekday[]; start: LocalTime; end: LocalTime };

/** Per-task input to suggestion. */
export type SuggestTask = {
  id: string;
  durationMin: number;
  deadlineAt?: EpochMs;
  priority: Priority;
  spaceId: string;
  projectId?: string;
  preferredWindows?: PreferredWindow[];
  routineId?: string;
  periodKey?: string;
  minGapDays?: number;
};

export type TargetDeficit = { name: string; deficitMin: number };

export type SuggestInput = {
  now: EpochMs;
  tz: TimeZone;
  settings: UserSettings;
  task: SuggestTask;
  range: Interval;
  busy: Interval[];
  hardBlocks: Interval[];
  softBlocks: SoftBlock[];
  exclusions: Interval[];
  productivity: number[];
  siblingOccurrences: Interval[];
  allowAfterDeadline?: boolean;
  targetDeficit: TargetDeficit | null;
};

export type CandidateScore = {
  startAt: EpochMs;
  endAt: EpochMs;
  dayIndex: number;
  urgency: number;
  productive: number;
  preferred: number;
  compact: number;
  soft: number;
  priorityBoost: number;
  score: number;
  quality: Quality;
};

const BIN_MS = 15 * 60000;
const DAY_ABBR = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/** True if the interval is physically placeable (ignores deadline): one day zone, not busy/hard/excluded, respects minGap. */
export function physicallyValid(input: SuggestInput, s: EpochMs, end: EpochMs): boolean {
  const s2 = input.settings.dayBoundaries;
  if (nightIntervals(s, end, s2, input.tz).length > 0) return false;
  const buffer = input.settings.bufferMin;
  const iv: Interval = { from: s, to: end };
  for (const bu of input.busy) if (overlaps(iv, expandInterval(bu, buffer))) return false;
  for (const h of input.hardBlocks) if (overlaps(iv, h)) return false;
  for (const e of input.exclusions) if (overlaps(iv, e)) return false;
  if (input.task.minGapDays != null) {
    const d = logicalDayOf(s, s2, input.tz);
    for (const sib of input.siblingOccurrences) {
      if (Math.abs(diffDays(logicalDayOf(sib.from, s2, input.tz), d)) < input.task.minGapDays) return false;
    }
  }
  return true;
}

/** True if the interval satisfies the deadline rule. */
export function deadlineOk(input: SuggestInput, end: EpochMs): boolean {
  if (input.task.deadlineAt == null || input.allowAfterDeadline) return true;
  return end <= input.task.deadlineAt;
}

function hasHistory(input: SuggestInput): boolean {
  return input.productivity.some((v) => v > 0);
}

function productiveFor(input: SuggestInput, s: EpochMs, end: EpochMs): number {
  if (!hasHistory(input)) return 0.5;
  const s2 = input.settings.dayBoundaries;
  const day = logicalDayOf(s, s2, input.tz);
  const weekdayIndex = weekdayOf(day) - 1;
  const d = end - s;
  const ds = toInstant(day, '00:00', input.tz); // wall-clock midnight anchors the 15-min bins
  let sum = 0;
  let cur = s;
  while (cur < end) {
    const bin = Math.floor((cur - ds) / BIN_MS);
    const binEnd = ds + (bin + 1) * BIN_MS;
    const e = Math.min(end, binEnd);
    if (e > cur) {
      const val = input.productivity[weekdayIndex * 96 + bin] ?? 0;
      sum += val * ((e - cur) / d);
    }
    cur = Math.max(binEnd, cur);
  }
  return sum;
}

function preferredFor(input: SuggestInput, s: EpochMs, end: EpochMs): number {
  const windows = input.task.preferredWindows;
  if (!windows || windows.length === 0) return 0.5;
  const s2 = input.settings.dayBoundaries;
  const day = logicalDayOf(s, s2, input.tz);
  const cand: Interval = { from: s, to: end };
  let covered = 0;
  for (const w of windows) {
    for (const dd of [day, addDays(day, 1)]) {
      if (!w.weekdays.includes(weekdayOf(dd))) continue;
      const ws = toInstant(dd, w.start, input.tz);
      const we = w.end <= w.start ? toInstant(addDays(dd, 1), w.end, input.tz) : toInstant(dd, w.end, input.tz);
      covered += overlapLen(cand, { from: ws, to: we });
    }
  }
  const d = end - s;
  return d > 0 ? clamp01(covered / d) : 0;
}

function compactFor(input: SuggestInput, s: EpochMs, end: EpochMs): number {
  const bufferMs = (input.settings.bufferMin + input.settings.granularityMin) * 60000;
  const MIN_60 = 60 * 60000;
  let gapBefore = Infinity;
  let gapAfter = Infinity;
  for (const b of input.busy) {
    if (b.to <= s) gapBefore = Math.min(gapBefore, s - b.to);
    else if (b.from >= end) gapAfter = Math.min(gapAfter, b.from - end);
  }
  if (gapBefore <= bufferMs || gapAfter <= bufferMs) return 1;
  if (gapBefore >= MIN_60 && gapAfter >= MIN_60) return 0.5;
  return 0;
}

function softFor(input: SuggestInput, s: EpochMs, end: EpochMs): number {
  const cand: Interval = { from: s, to: end };
  let m = 0;
  for (const sb of input.softBlocks) {
    const v = overlapFraction(cand, sb.interval) * sb.confidence;
    if (v > m) m = v;
  }
  return m;
}

/** Score a single candidate interval `[s, s+duration)`. Returns the per-term breakdown. */
export function scoreCandidate(input: SuggestInput, s: EpochMs): CandidateScore {
  const end = s + input.task.durationMin * 60000;
  const s2 = input.settings.dayBoundaries;
  const dayIndex = diffDays(logicalDayOf(input.range.from, s2, input.tz), logicalDayOf(s, s2, input.tz));
  const urgency =
    input.task.deadlineAt == null
      ? 1 - (dayIndex / 7) * 0.5
      : input.task.deadlineAt <= input.now
        ? 1 // overdue → most urgent
        : 1 - clamp01((s - input.now) / (input.task.deadlineAt - input.now));
  const productive = productiveFor(input, s, end);
  const preferred = preferredFor(input, s, end);
  const compact = compactFor(input, s, end);
  const soft = softFor(input, s, end);
  const PRIORITY_BOOST: Record<Priority, number> = { 1: 1, 2: 0.66, 3: 0.33, 4: 0 };
  const priorityBoost = (PRIORITY_BOOST[input.task.priority] ?? 0) * (dayIndex === 0 ? 1 : 0.5);
  const score =
    0.35 * urgency + 0.2 * productive + 0.25 * preferred + 0.1 * compact + 0.1 * priorityBoost - 0.6 * soft;
  const quality: Quality = soft > 0.3 ? 'poor' : score >= 0.6 ? 'good' : score >= 0.35 ? 'ok' : 'poor';
  return { startAt: s, endAt: end, dayIndex, urgency, productive, preferred, compact, soft, priorityBoost, score, quality };
}

function buildReasons(input: SuggestInput, c: CandidateScore): ReasonChip[] {
  const chips: ReasonChip[] = [];
  if (input.task.deadlineAt != null) {
    const dd = toLocal(input.task.deadlineAt, input.tz).date;
    chips.push({ code: 'before_deadline', params: { day: DAY_ABBR[weekdayOf(dd) - 1] as string } });
  }
  if (input.targetDeficit && input.targetDeficit.deficitMin >= 60) {
    chips.push({
      code: 'target_deficit',
      params: { name: input.targetDeficit.name, deficitMin: input.targetDeficit.deficitMin },
    });
  }
  if (c.preferred >= 0.99) chips.push({ code: 'preferred_window', params: {} });
  if (c.productive >= 0.7) chips.push({ code: 'productive_time', params: {} });
  if (c.soft > 0) chips.push({ code: 'near_break', params: {} });
  if (c.compact === 1) chips.push({ code: 'fits_gap', params: {} });
  return chips.slice(0, 3);
}

/** Suggest top-3 non-overlapping slots for a task. */
export function suggest(input: SuggestInput): { slots: SuggestedSlot[]; reasonIfEmpty: UnfitReason | null } {
  const gran = input.settings.granularityMin * 60000;
  const dur = input.task.durationMin * 60000;
  const first = Math.max(input.range.from, ceilTo(input.now, input.settings.granularityMin));

  const candidates: CandidateScore[] = [];
  let deadlineBlocked = false;

  for (let s = first; s + dur <= input.range.to; s += gran) {
    const end = s + dur;
    if (!physicallyValid(input, s, end)) continue;
    if (!deadlineOk(input, end)) {
      deadlineBlocked = true;
      continue;
    }
    candidates.push(scoreCandidate(input, s));
  }

  if (candidates.length === 0) {
    return { slots: [], reasonIfEmpty: reasonForEmpty(input, dur, deadlineBlocked) };
  }

  candidates.sort((a, b) => b.score - a.score || a.startAt - b.startAt);
  const picked: CandidateScore[] = [];
  for (const c of candidates) {
    if (picked.length >= 3) break;
    if (!picked.some((p) => overlaps({ from: p.startAt, to: p.endAt }, { from: c.startAt, to: c.endAt }))) {
      picked.push(c);
    }
  }

  const slots: SuggestedSlot[] = picked.map((c, i) => {
    const rank = (i + 1) as 1 | 2 | 3;
    const quality: Quality = rank === 1 && c.quality === 'good' ? 'best' : c.quality;
    return { startAt: c.startAt, endAt: c.endAt, quality, rank, reasons: buildReasons(input, c) };
  });
  return { slots, reasonIfEmpty: null };
}

function reasonForEmpty(input: SuggestInput, dur: EpochMs, deadlineBlocked: boolean): UnfitReason {
  if (input.task.deadlineAt != null && !input.allowAfterDeadline && deadlineBlocked) return 'no_slot_before_deadline';
  const s2 = input.settings.dayBoundaries;
  const dayZones = dayZoneIntervals(input.range.from, input.range.to, s2, input.tz);
  const blocked = mergeIntervals([
    ...input.busy.map((b) => expandInterval(b, input.settings.bufferMin)),
    ...input.hardBlocks,
    ...input.exclusions,
  ]);
  const free = subtractIntervals(dayZones, blocked);
  if (maxSpan(free) < dur) return 'too_long';
  return 'no_free_slot';
}