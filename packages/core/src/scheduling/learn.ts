import type { BlockDTO, BlockSource, EpochMs, Interval, LocalDate, LocalTime, TimeZone, UserSettings, Weekday } from '@prime/contracts';
import { addDays, toLocal, weekdayOf } from '../time/helpers.ts';
import { dayEndInstant, dayStartInstant, logicalDayOf } from '../time/boundaries.ts';
import { overlapLen } from './intervals.ts';

const BIN_MS = 15 * 60000;
const MIN = 60000;
const USED_THRESHOLD_MIN = 60; // ≥1h used to consider a day
const WINDOW_USED_BEFORE_AFTER_MIN = 15; // ≥15 used minutes within 60 min before & after
const LUNCH_START = 11 * 60; // 11:00
const LUNCH_END = 14 * 60 + 30; // 14:30

/** Per-day used intervals (done actuals ∪ busy timed ∪ in_progress actual). */
export type LearnedHistory = { date: LocalDate; used: Interval[] }[];

/** A learned/rejection block to persist. id present when updating an existing block. */
export type LearnedBlockUpsert = {
  id?: string;
  kind: 'learned';
  name: string;
  weekdays: Weekday[];
  start: LocalTime;
  end: LocalTime;
  confidence: number;
  source: BlockSource;
  suppressed: boolean;
};

export type LearnBreaksInput = {
  now: EpochMs;
  tz: TimeZone;
  settings: UserSettings;
  history: LearnedHistory;
  existingLearned: BlockDTO[];
  suppressed: BlockDTO[];
};

export type LearnBreaksResult = { upserts: LearnedBlockUpsert[]; removals: BlockDTO[] };

/** Learn breaks from history (steps 1–6), plus decay/removal of stale learned blocks. */
export function learnBreaks(input: LearnBreaksInput): LearnBreaksResult {
  const s2 = input.settings.dayBoundaries;
  const Y = input.settings.learnWeeks;
  const X = input.settings.learnHits;
  const minWindowMin = input.settings.learnMinWindowMin;

  const historyByDay = new Map<string, Interval[]>();
  for (const h of input.history) historyByDay.set(h.date, h.used);

  // Steps 1–3: per-weekday candidates in local-minute-of-day space.
  const candidates: Candidate[] = [];
  for (let w = 1 as Weekday; w <= 7; w++) {
    const today = logicalDayOf(input.now, s2, input.tz);
    const dayWindows: { day: number; start: number; end: number }[] = [];
    const offset = (weekdayOf(today) - w + 7) % 7;
    for (let i = 0; i < Y; i++) {
      const date = addDays(today, -(offset + i * 7));
      const used = (historyByDay.get(date) ?? []).filter((iv) => iv.to - iv.from > 0);
      const wins = qualifyingWindowsForDay(date, used, input.tz, s2, minWindowMin);
      for (const win of wins) dayWindows.push({ day: i, start: win.start, end: win.end });
    }
    const cands = findCandidates(dayWindows, X, minWindowMin);
    for (const c of cands) candidates.push(toCandidate(w, c));
  }

  // Step 4: merge candidates across weekdays within ±15m, times = median, rounded to 15m.
  const clusters = clusterCandidates(candidates);

  // Step 6: upsert / skip suppressed / decay & removal.
  const upserts: LearnedBlockUpsert[] = [];
  const removals: BlockDTO[] = [];
  const reObserved = new Set<string>();

  for (const cl of clusters) {
    const confidence = clusterConfidence(cl, Y);
    const start = minutesToLocalTime(cl.start);
    const end = minutesToLocalTime(cl.end);
    const candLocal = { start: cl.start, end: cl.end };

    const existing = input.existingLearned.filter((b) => b.source === 'history' && !b.suppressed);
    const match = existing.find((b) => matchesBlock(b, cl.weekdays, candLocal));
    if (match) {
      reObserved.add(match.id);
      upserts.push({
        id: match.id,
        kind: 'learned',
        name: windowIsLunch(cl.start, cl.end) ? 'Lunch?' : 'Break?',
        weekdays: mergeWeekdays(match.weekdays, cl.weekdays),
        start,
        end,
        confidence,
        source: 'history',
        suppressed: false,
      });
    } else {
      const suppressedMatch = input.suppressed.find((b) => matchesBlock(b, cl.weekdays, candLocal));
      if (suppressedMatch) continue; // user deleted it → skip
      upserts.push({
        kind: 'learned',
        name: windowIsLunch(cl.start, cl.end) ? 'Lunch?' : 'Break?',
        weekdays: cl.weekdays,
        start,
        end,
        confidence,
        source: 'history',
        suppressed: false,
      });
    }
  }

  // Decay & removal for learned blocks not re-observed.
  for (const b of input.existingLearned) {
    if (b.kind !== 'learned' || b.suppressed || reObserved.has(b.id)) continue;
    const weeks = Math.floor((input.now - b.updatedAt) / (7 * 24 * 60 * MIN));
    if (weeks < 6) continue;
    const conf = Math.round((b.confidence ?? 0) - 0.1 * weeks);
    if (conf < 0.4) {
      removals.push(b);
    } else {
      upserts.push({
        id: b.id,
        kind: 'learned',
        name: b.name,
        weekdays: b.weekdays,
        start: b.start,
        end: b.end,
        confidence: conf,
        source: b.source,
        suppressed: false,
      });
    }
  }

  return { upserts, removals };
}

/** A "never here" rejection creates/strengthens a learned block; overlapping
 * blocks (any source) are merged so rejections can't pile up duplicates. */
export function applyRejection(
  existingLearned: BlockDTO[],
  rejection: { startAt: EpochMs; endAt: EpochMs },
  tz: TimeZone,
  settings: UserSettings,
): LearnedBlockUpsert {
  const s2 = settings.dayBoundaries;
  const weekday = weekdayOf(logicalDayOf(rejection.startAt, s2, tz));
  const startAt = roundTo15(rejection.startAt);
  const endAt = roundTo15(rejection.endAt);
  const start = toLocal(startAt, tz).time;
  const end = toLocal(endAt, tz).time;
  const rejLocal = { start: minutesOf(start), end: minutesOf(start) + localSpanOf(start, end) };

  const match = existingLearned.find(
    (b) => b.weekdays.includes(weekday) && localOverlaps(rejLocal, localRangeOf(b.start, b.end)),
  );
  const confidence = match ? Math.min(0.95, Math.round(((match.confidence ?? 0.6) + 0.15) * 100) / 100) : 0.6;
  const merged = match ? localRangeOf(match.start, match.end) : rejLocal;
  const fromMin = Math.min(rejLocal.start, merged.start);
  const toMin = Math.max(rejLocal.end, merged.end);

  return {
    ...(match ? { id: match.id } : {}),
    kind: 'learned',
    name: 'Break?',
    weekdays: match ? match.weekdays : [weekday],
    start: minutesToLocalTime(fromMin),
    end: minutesToLocalTime(toMin),
    confidence,
    source: match ? match.source : 'rejection',
    suppressed: false,
  };
}

// --- helpers ---

function roundTo15(t: EpochMs): EpochMs {
  return Math.round(t / BIN_MS) * BIN_MS;
}

function minutesOf(t: LocalTime): number {
  const [h, m] = t.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

function minutesToLocalTime(m: number): LocalTime {
  const local = ((m % 1440) + 1440) % 1440;
  const h = Math.floor(local / 60);
  const mm = local % 60;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}` as LocalTime;
}

function localSpanOf(start: LocalTime, end: LocalTime): number {
  const s = minutesOf(start);
  const e = minutesOf(end);
  return e <= s ? e + 1440 - s : e - s;
}

function localRangeOf(start: LocalTime, end: LocalTime): { start: number; end: number } {
  const s = minutesOf(start);
  return { start: s, end: s + localSpanOf(start, end) };
}

function localOverlaps(a: { start: number; end: number }, b: { start: number; end: number }): boolean {
  return a.start < b.end && b.start < a.end;
}

function usedMinutes(used: Interval[], a: EpochMs, b: EpochMs): number {
  let sum = 0;
  for (const u of used) sum += overlapLen(u, { from: a, to: b });
  return sum / MIN;
}

function qualifyingWindowsForDay(
  date: LocalDate,
  used: Interval[],
  tz: TimeZone,
  s: UserSettings['dayBoundaries'],
  minWindowMin: number,
): { start: number; end: number }[] {
  const zoneStart = dayStartInstant(date, s, tz);
  const zoneEnd = dayEndInstant(date, s, tz);
  if (zoneEnd - zoneStart < USED_THRESHOLD_MIN * MIN) return [];
  if (usedMinutes(used, zoneStart, zoneEnd) < USED_THRESHOLD_MIN) return [];

  const nbins = Math.floor((zoneEnd - zoneStart) / BIN_MS);
  const occupied: boolean[] = new Array(nbins).fill(false);
  for (let i = 0; i < nbins; i++) {
    const a = zoneStart + i * BIN_MS;
    const b = a + BIN_MS;
    for (const u of used) {
      if (overlapLen(u, { from: a, to: b }) > 0) {
        occupied[i] = true;
        break;
      }
    }
  }

  const out: { start: number; end: number }[] = [];
  let i = 0;
  while (i < nbins) {
    if (occupied[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < nbins && !occupied[j]) j++;
    const runStart = zoneStart + i * BIN_MS;
    const runEnd = zoneStart + j * BIN_MS;
    if (runEnd - runStart >= minWindowMin * MIN) {
      const before = usedMinutes(used, runStart - 60 * MIN, runStart);
      const after = usedMinutes(used, runEnd, runEnd + 60 * MIN);
      if (before >= WINDOW_USED_BEFORE_AFTER_MIN && after >= WINDOW_USED_BEFORE_AFTER_MIN) {
        const startMin = minutesOf(toLocal(runStart, tz).time);
        out.push({ start: startMin, end: startMin + (runEnd - runStart) / MIN });
      }
    }
    i = j;
  }
  return out;
}

type Candidate = {
  weekday: Weekday;
  start: number;
  end: number;
  contrib: Map<number, { start: number; end: number }>;
  hits: number;
  ratioSum: number;
};

function findCandidates(
  dayWindows: { day: number; start: number; end: number }[],
  X: number,
  minWindowMin: number,
): { start: number; end: number; contrib: Map<number, { start: number; end: number }> }[] {
  if (dayWindows.length === 0) return [];
  const boundaries = [...new Set(dayWindows.flatMap((w) => [w.start, w.end]))].sort((a, b) => a - b);
  const candidates: { start: number; end: number; contrib: Map<number, { start: number; end: number }> }[] = [];
  let current: { start: number; end: number; contrib: Map<number, { start: number; end: number }> } | null = null;

  for (let i = 0; i < boundaries.length - 1; i++) {
    const a = boundaries[i] as number;
    const b = boundaries[i + 1] as number;
    if (a >= b) continue;
    const covering = dayWindows.filter((w) => w.start <= a && w.end >= b);
    const daySet = new Set(covering.map((w) => w.day));
    if (daySet.size >= X) {
      if (!current) current = { start: a, end: b, contrib: new Map() };
      current.end = b;
      for (const w of covering) if (!current.contrib.has(w.day)) current.contrib.set(w.day, { start: w.start, end: w.end });
    } else if (current) {
      candidates.push(current);
      current = null;
    }
  }
  if (current) candidates.push(current);
  return candidates.filter((c) => c.end - c.start >= minWindowMin);
}

function toCandidate(
  weekday: Weekday,
  c: { start: number; end: number; contrib: Map<number, { start: number; end: number }> },
): Candidate {
  const len = c.end - c.start;
  let ratioSum = 0;
  for (const win of c.contrib.values()) ratioSum += len > 0 ? overlapLen({ from: win.start, to: win.end }, { from: c.start, to: c.end }) / len : 0;
  return { weekday, start: c.start, end: c.end, contrib: c.contrib, hits: c.contrib.size, ratioSum };
}

type Cluster = {
  weekdays: Weekday[];
  start: number;
  end: number;
  hits: number;
  ratioSum: number;
};

function clusterCandidates(candidates: Candidate[]): Cluster[] {
  const sorted = [...candidates].sort((a, b) => a.start - b.start || a.end - b.end);
  const clusters: Cluster[] = [];
  const TOL = 15;

  for (const c of sorted) {
    let placed = false;
    for (const cl of clusters) {
      if (Math.abs(cl.start - c.start) <= TOL && Math.abs(cl.end - c.end) <= TOL) {
        cl.weekdays = mergeWeekdays(cl.weekdays, [c.weekday]);
        cl.hits += c.hits;
        cl.ratioSum += c.ratioSum;
        const ss = [...cl.weekdays.map(() => cl.start), c.start].sort((a, b) => a - b);
        const es = [...cl.weekdays.map(() => cl.end), c.end].sort((a, b) => a - b);
        cl.start = medianOf(ss);
        cl.end = medianOf(es);
        placed = true;
        break;
      }
    }
    if (!placed) {
      clusters.push({ weekdays: [c.weekday], start: c.start, end: c.end, hits: c.hits, ratioSum: c.ratioSum });
    }
  }

  return clusters.map((cl) => ({
    weekdays: cl.weekdays,
    start: Math.round(cl.start / 15) * 15,
    end: Math.round(cl.end / 15) * 15,
    hits: cl.hits,
    ratioSum: cl.ratioSum,
  }));
}

function medianOf(nums: number[]): number {
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] as number;
  return ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

/** Step 5 — confidence = (hits / totalDays) × meanOverlapRatio, rounded to 0.01. */
function clusterConfidence(cl: Cluster, Y: number): number {
  const totalDays = cl.weekdays.length * Y;
  if (cl.hits === 0 || totalDays === 0) return 0;
  const meanRatio = cl.ratioSum / cl.hits;
  return Math.round(((cl.hits / totalDays) * meanRatio) * 100) / 100;
}

function mergeWeekdays(a: Weekday[], b: Weekday[]): Weekday[] {
  return [...new Set([...a, ...b])].sort((x, y) => x - y) as Weekday[];
}

function matchesBlock(block: BlockDTO, weekdays: Weekday[], candLocal: { start: number; end: number }): boolean {
  const shared = weekdays.some((w) => block.weekdays.includes(w));
  if (!shared) return false;
  const blk = localRangeOf(block.start, block.end);
  const len = candLocal.end - candLocal.start;
  const overlap = Math.max(0, Math.min(candLocal.end, blk.end) - Math.max(candLocal.start, blk.start));
  return len > 0 && overlap / len >= 0.5;
}

function windowIsLunch(startMin: number, endMin: number): boolean {
  return startMin >= LUNCH_START && endMin <= LUNCH_END;
}