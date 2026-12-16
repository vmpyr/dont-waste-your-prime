import type { BoundarySettings, EpochMs, TimeZone } from '@prime/contracts';
import { startOfLocalDate, weekdayOf } from '../time/helpers.ts';
import { weekOf } from '../time/boundaries.ts';

const DAYS = 7;
const BINS = 96; // 24h / 15m
const BIN_MS = 15 * 60000;
const DAY_MS = 24 * 3600 * 1000;
const HISTORY_MIN = 5; // ≥5 done tasks ⇒ hasHistory

/** A done task's actual (wall-clock) interval. */
export type DoneActual = { spaceId: string; actualStart: EpochMs; actualEnd: EpochMs };

function localDateOf(t: EpochMs, tz: TimeZone): string {
  return Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz).toPlainDate().toString();
}

/**
 * Build the 7×96 (weekday × 15-min bin) normalized productivity matrix for a space
 * from done tasks' actual intervals over the last 8 weeks. Index = weekdayIndex*96 + bin,
 * weekdayIndex 0=Mon…6=Sun, bin 0..95 (wall-clock 15-min slice).
 */
export function buildProductivity(
  done: DoneActual[],
  spaceId: string,
  now: EpochMs,
  tz: TimeZone,
  s: BoundarySettings,
): { matrix: number[]; hasHistory: boolean } {
  const matrix: number[] = new Array(DAYS * BINS).fill(0);
  const weekStartMs = weekOf(now, s, tz, 1).from;
  const windowFrom = weekStartMs - 8 * 7 * DAY_MS; // last 8 weeks ending at the current week start
  const windowTo = now;

  let historyCount = 0;

  for (const task of done) {
    if (task.spaceId !== spaceId) continue;
    const a = Math.max(task.actualStart, windowFrom);
    const b = Math.min(task.actualEnd, windowTo);
    if (a >= b) continue;
    historyCount++;
    const startDay = startOfLocalDate(localDateOf(a, tz), tz);
    const endDay = startOfLocalDate(localDateOf(b - 1, tz), tz);
    for (let t = startDay; t <= endDay; t += DAY_MS) {
      const dayStart = t;
      const weekdayIndex = weekdayOf(localDateOf(t, tz)) - 1;
      addToDay(matrix, weekdayIndex, dayStart, a, b);
    }
  }

  let max = 0;
  for (const v of matrix) if (v > max) max = v;
  if (max > 0) {
    for (let i = 0; i < matrix.length; i++) matrix[i] = (matrix[i] as number) / max;
  }
  return { matrix, hasHistory: historyCount >= HISTORY_MIN };
}

function addToDay(matrix: number[], weekdayIndex: number, dayStart: EpochMs, a: EpochMs, b: EpochMs): void {
  const lo = Math.max(a, dayStart);
  const hi = Math.min(b, dayStart + DAY_MS);
  if (lo >= hi) return;
  let cur = lo;
  while (cur < hi) {
    const bin = Math.floor((cur - dayStart) / BIN_MS);
    if (bin >= BINS) break;
    const binEnd = dayStart + (bin + 1) * BIN_MS;
    const end = Math.min(hi, binEnd);
    if (end > cur) {
      const idx = weekdayIndex * BINS + bin;
      matrix[idx] = (matrix[idx] as number) + (end - cur) / 60000;
    }
    cur = Math.max(binEnd, cur);
  }
}