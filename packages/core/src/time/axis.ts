import type { BoundarySettings, EpochMs, LocalDate, LocalTime, TimeZone } from '@prime/contracts';
import { boundaryFor, dayEndInstant } from './boundaries.ts';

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