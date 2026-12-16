import type { EpochMs, Interval, Minutes } from '@prime/contracts';

/** Length of an interval in ms. */
export function intervalLength(iv: Interval): number {
  return Math.max(0, iv.to - iv.from);
}

/** Overlapping length (ms) of two intervals, >= 0. */
export function overlapLen(a: Interval, b: Interval): number {
  return Math.max(0, Math.min(a.to, b.to) - Math.max(a.from, b.from));
}

/** True if two intervals share any positive-length overlap. */
export function overlaps(a: Interval, b: Interval): boolean {
  return overlapLen(a, b) > 0;
}

/** Fraction (0..1) of `a` covered by `b`. */
export function overlapFraction(a: Interval, b: Interval): number {
  const len = intervalLength(a);
  if (len <= 0) return 0;
  return Math.min(1, overlapLen(a, b) / len);
}

/** Expand an interval by `bufferMin` minutes on both sides. */
export function expandInterval(iv: Interval, bufferMin: Minutes): Interval {
  const b = bufferMin * 60000;
  return { from: iv.from - b, to: iv.to + b };
}

/** Merge overlapping/touching intervals into a sorted list. */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a.from - b.from || a.to - b.to);
  const out: Interval[] = [sorted[0] as Interval];
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i] as Interval;
    const last = out[out.length - 1] as Interval;
    if (cur.from <= last.to) {
      last.to = Math.max(last.to, cur.to);
    } else {
      out.push({ ...cur });
    }
  }
  return out;
}

/** Subtract `sub` intervals from `base`, returning the remaining pieces. */
export function subtractIntervals(base: Interval[], sub: Interval[]): Interval[] {
  let result = mergeIntervals(base);
  for (const s of sub) {
    const next: Interval[] = [];
    for (const iv of result) {
      if (s.from <= iv.from && iv.to <= s.to) continue; // fully removed
      if (iv.to <= s.from || s.to <= iv.from) {
        next.push(iv);
        continue;
      }
      if (iv.from < s.from) next.push({ from: iv.from, to: Math.min(s.from, iv.to) });
      if (s.to < iv.to) next.push({ from: s.to, to: iv.to });
    }
    result = next;
  }
  return result;
}

/** Length of the single largest interval in a list, in ms. */
export function maxSpan(intervals: Interval[]): number {
  let m = 0;
  for (const iv of intervals) m = Math.max(m, intervalLength(iv));
  return m;
}

/** Clip an interval to a containing range. */
export function clipInterval(iv: Interval, from: EpochMs, to: EpochMs): Interval | null {
  const a = Math.max(iv.from, from);
  const b = Math.min(iv.to, to);
  return a < b ? { from: a, to: b } : null;
}