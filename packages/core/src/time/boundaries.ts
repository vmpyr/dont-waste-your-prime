import type { BoundarySettings, DayBoundary, EpochMs, Interval, LocalDate, TimeZone, Weekday } from '@prime/contracts';
import { addDays, toInstant, weekdayOf } from './helpers.ts';

/** Boundary for a calendar date (per-weekday or default). */
export function boundaryFor(date: LocalDate, s: BoundarySettings): DayBoundary {
  if (!s.perWeekday) return s.default;
  return s.days[weekdayOf(date)] ?? s.default;
}

function dayStartFor(date: LocalDate, s: BoundarySettings, tz: TimeZone): EpochMs {
  return toInstant(date, boundaryFor(date, s).start, tz);
}

function dayEndFor(date: LocalDate, s: BoundarySettings, tz: TimeZone): EpochMs {
  const b = boundaryFor(date, s);
  if (b.end <= b.start) return toInstant(addDays(date, 1), b.end, tz);
  return toInstant(date, b.end, tz);
}

/** Instant of the start of logical day `date`. */
export function dayStartInstant(date: LocalDate, s: BoundarySettings, tz: TimeZone): EpochMs {
  return dayStartFor(date, s, tz);
}

/** Instant of the end of the day zone for logical day `date` (night begins). */
export function dayEndInstant(date: LocalDate, s: BoundarySettings, tz: TimeZone): EpochMs {
  return dayEndFor(date, s, tz);
}

/** The logical day D with dayStart(D) <= t < dayStart(D+1). */
export function logicalDayOf(t: EpochMs, s: BoundarySettings, tz: TimeZone): LocalDate {
  const date = Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz).toPlainDate().toString();
  if (t < dayStartFor(date, s, tz)) return addDays(date, -1);
  return date;
}

/** t falls in the night zone dayEnd(D) <= t < dayStart(D+1). */
export function isNight(t: EpochMs, s: BoundarySettings, tz: TimeZone): boolean {
  const d = logicalDayOf(t, s, tz);
  return t >= dayEndFor(d, s, tz) && t < dayStartFor(addDays(d, 1), s, tz);
}

/** Week (from the first logical day whose weekday == weekStart) containing t. */
export function weekOf(
  t: EpochMs,
  s: BoundarySettings,
  tz: TimeZone,
  weekStart: Weekday,
): { weekStartDate: LocalDate; from: EpochMs; to: EpochMs } {
  const d = logicalDayOf(t, s, tz);
  const delta = (weekdayOf(d) - weekStart + 7) % 7;
  const weekStartDate = addDays(d, -delta);
  const from = dayStartFor(weekStartDate, s, tz);
  const to = dayStartFor(addDays(weekStartDate, 7), s, tz);
  return { weekStartDate, from, to };
}

/** Night intervals within [from, to), clipped. */
export function nightIntervals(from: EpochMs, to: EpochMs, s: BoundarySettings, tz: TimeZone): Interval[] {
  const out: Interval[] = [];
  let d = logicalDayOf(from, s, tz);
  while (dayStartFor(d, s, tz) < to) {
    const a = Math.max(dayEndFor(d, s, tz), from);
    const b = Math.min(dayStartFor(addDays(d, 1), s, tz), to);
    if (a < b) out.push({ from: a, to: b });
    d = addDays(d, 1);
  }
  return out;
}

/** Day-zone intervals within [from, to), clipped. */
export function dayZoneIntervals(from: EpochMs, to: EpochMs, s: BoundarySettings, tz: TimeZone): Interval[] {
  const out: Interval[] = [];
  let d = logicalDayOf(from, s, tz);
  while (dayStartFor(d, s, tz) < to) {
    const a = Math.max(dayStartFor(d, s, tz), from);
    const b = Math.min(dayEndFor(d, s, tz), to);
    if (a < b) out.push({ from: a, to: b });
    d = addDays(d, 1);
  }
  return out;
}