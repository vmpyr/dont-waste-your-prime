import type { BoundarySettings, EpochMs, Interval, LocalDate, LocalTime, TimeZone } from '@prime/contracts';
import { boundaryFor, dayEndInstant, nightIntervals } from './boundaries.ts';
import { addDays, startOfLocalDate } from './helpers.ts';

/** Minimum day-start clock time across the visible dates. */
export function axisOrigin(dates: LocalDate[], s: BoundarySettings): LocalTime {
  let min: LocalTime | null = null;
  for (const d of dates) {
    const t = boundaryFor(d, s).start;
    if (min === null || t < min) min = t;
  }
  return min ?? s.default.start;
}

/** Wall-clock minutes from `date @ originTime` to `t` (field diff, not elapsed ms). */
export function wallMinutesFrom(date: LocalDate, originTime: LocalTime, t: EpochMs, tz: TimeZone): number {
  const origin = Temporal.PlainDateTime.from(`${date}T${originTime}`);
  const target = Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz).toPlainDateTime();
  return Math.round(target.since(origin).total('minutes'));
}

/** Axis length (wall-clock minutes) for night-collapsed rendering. */
export function collapsedAxisEnd(dates: LocalDate[], s: BoundarySettings, tz: TimeZone): number {
  const origin = axisOrigin(dates, s);
  let max = 0;
  for (const d of dates) {
    const m = wallMinutesFrom(d, origin, dayEndInstant(d, s, tz), tz);
    if (m > max) max = m;
  }
  return max;
}

export interface MinuteSpan {
  startMin: number;
  endMin: number;
}

export interface AxisSegment {
  kind: 'hours' | 'sleep';
  startMin: number;
  endMin: number;
  topPx: number;
  heightPx: number;
}

export interface CalendarAxis {
  segments: AxisSegment[];
  totalHeightPx: number;
  hourPx: number;
  stripPx: number;
  collapsed: boolean;
}

function clampMin(min: number): number {
  return Math.max(0, Math.min(1440, min));
}

/** Night spans of `date`, in wall-clock minutes from 00:00. */
export function dayNightMinuteSpans(date: LocalDate, s: BoundarySettings, tz: TimeZone): MinuteSpan[] {
  const from = startOfLocalDate(date, tz);
  const to = startOfLocalDate(addDays(date, 1), tz);
  const intervals: Interval[] = nightIntervals(from, to, s, tz);
  const out: MinuteSpan[] = [];
  for (const iv of intervals) {
    const startMin = clampMin(wallMinutesFrom(date, '00:00', iv.from, tz));
    const endMin = clampMin(wallMinutesFrom(date, '00:00', iv.to, tz));
    if (startMin < endMin) out.push({ startMin, endMin });
  }
  return out;
}

function intersectSpans(a: MinuteSpan[], b: MinuteSpan[]): MinuteSpan[] {
  const out: MinuteSpan[] = [];
  for (const x of a) {
    for (const y of b) {
      const startMin = Math.max(x.startMin, y.startMin);
      const endMin = Math.min(x.endMin, y.endMin);
      if (startMin < endMin) out.push({ startMin, endMin });
    }
  }
  out.sort((p, q) => p.startMin - q.startMin);
  return out;
}

/** Night spans common to every visible date. */
export function commonNightMinuteSpans(dates: LocalDate[], s: BoundarySettings, tz: TimeZone): MinuteSpan[] {
  if (dates.length === 0) return [];
  let out = dayNightMinuteSpans(dates[0] as LocalDate, s, tz);
  for (let i = 1; i < dates.length; i++) {
    out = intersectSpans(out, dayNightMinuteSpans(dates[i] as LocalDate, s, tz));
  }
  return out;
}

/** Common night spans snapped inward to whole hours, at least one hour long. */
export function collapsibleSleepSpans(dates: LocalDate[], s: BoundarySettings, tz: TimeZone): MinuteSpan[] {
  const out: MinuteSpan[] = [];
  for (const span of commonNightMinuteSpans(dates, s, tz)) {
    const startMin = Math.ceil(span.startMin / 60) * 60;
    const endMin = Math.floor(span.endMin / 60) * 60;
    if (endMin - startMin >= 60) out.push({ startMin, endMin });
  }
  return out;
}

/** Build the segmented axis: full day when expanded, collapsed nights otherwise. */
export function buildCalendarAxis(
  dates: LocalDate[],
  s: BoundarySettings,
  tz: TimeZone,
  opts: { expanded: boolean; hourPx: number; stripPx?: number },
): CalendarAxis {
  const hourPx = opts.hourPx;
  const stripPx = opts.stripPx ?? 28;
  const sleeps = collapsibleSleepSpans(dates, s, tz);
  if (opts.expanded || sleeps.length === 0) {
    return {
      segments: [{ kind: 'hours', startMin: 0, endMin: 1440, topPx: 0, heightPx: 24 * hourPx }],
      totalHeightPx: 24 * hourPx,
      hourPx,
      stripPx,
      collapsed: false,
    };
  }
  const segments: AxisSegment[] = [];
  let cursor = 0;
  let y = 0;
  const emit = (kind: AxisSegment['kind'], startMin: number, endMin: number, heightPx: number): void => {
    segments.push({ kind, startMin, endMin, topPx: y, heightPx });
    y += heightPx;
  };
  for (const c of sleeps) {
    if (c.startMin > cursor) {
      emit('hours', cursor, c.startMin, ((c.startMin - cursor) / 60) * hourPx);
    }
    emit('sleep', c.startMin, c.endMin, stripPx);
    cursor = c.endMin;
  }
  if (cursor < 1440) emit('hours', cursor, 1440, ((1440 - cursor) / 60) * hourPx);
  return { segments, totalHeightPx: y, hourPx, stripPx, collapsed: true };
}

/** Map wall-clock minutes to axis y in pixels. */
export function axisMinToY(axis: CalendarAxis, min: number): number {
  const m = clampMin(min);
  for (const seg of axis.segments) {
    if (m >= seg.startMin && m <= seg.endMin) {
      const span = seg.endMin - seg.startMin;
      if (span <= 0) return seg.topPx;
      return seg.topPx + ((m - seg.startMin) / span) * seg.heightPx;
    }
  }
  return axis.totalHeightPx;
}

/** Map axis y in pixels back to wall-clock minutes. */
export function axisYToMin(axis: CalendarAxis, yPx: number): number {
  const y = Math.max(0, Math.min(axis.totalHeightPx, yPx));
  const len = axis.segments.length;
  for (let i = 0; i < len; i++) {
    const seg = axis.segments[i] as AxisSegment;
    const isLast = i === len - 1;
    if (y < seg.topPx + seg.heightPx || isLast) {
      if (seg.kind === 'hours') {
        return seg.startMin + ((y - seg.topPx) / axis.hourPx) * 60;
      }
      return y - seg.topPx < seg.heightPx / 2 ? seg.startMin : seg.endMin;
    }
  }
  return 1440;
}

/** Visible slices of [startMin, endMin] projected onto the axis' hour segments. */
export function projectIntervalToAxis(
  axis: CalendarAxis,
  startMin: number,
  endMin: number,
): Array<{ startMin: number; endMin: number; topPx: number; heightPx: number }> {
  const out: Array<{ startMin: number; endMin: number; topPx: number; heightPx: number }> = [];
  for (const seg of axis.segments) {
    if (seg.kind !== 'hours') continue;
    const a = Math.max(startMin, seg.startMin);
    const b = Math.min(endMin, seg.endMin);
    if (a >= b) continue;
    const topPx = seg.topPx + ((a - seg.startMin) / 60) * axis.hourPx;
    const heightPx = ((b - a) / 60) * axis.hourPx;
    out.push({ startMin: a, endMin: b, topPx, heightPx });
  }
  return out;
}
