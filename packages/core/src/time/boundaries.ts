import type {
  BoundarySettings,
  DayBoundary,
  EpochMs,
  Interval,
  LocalDate,
  LocalTime,
  TimeZone,
  Weekday,
} from '@prime/contracts';
import { addDays, startOfLocalDate, toInstant, toLocal, weekdayOf } from './helpers.ts';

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

/** Calendar-true local date of `t`. */
export function logicalDayOf(t: EpochMs, _s: BoundarySettings, tz: TimeZone): LocalDate {
  return toLocal(t, tz).date;
}

/**
 * User's logical day containing instant `t`. For an overnight boundary the
 * hours before the next day's start still belong to the previous user day.
 */
export function userDayOf(t: EpochMs, s: BoundarySettings, tz: TimeZone): LocalDate {
  const d = toLocal(t, tz).date;
  const prev = addDays(d, -1);
  const prevB = boundaryFor(prev, s);
  if (prevB.end <= prevB.start && t < dayStartInstant(d, s, tz)) {
    return prev;
  }
  return d;
}

/**
 * Resolve a wall-clock `HH:MM` within `userDay`. On an overnight user day,
 * times before `start` (e.g. 00:30 for an 08:00 start) land on the next
 * calendar date; times at or after `start` stay on `userDay`.
 */
export function resolveTimeInUserDay(
  userDay: LocalDate,
  time: LocalTime,
  s: BoundarySettings,
  tz: TimeZone,
): EpochMs {
  const b = boundaryFor(userDay, s);
  if (b.end <= b.start && time < b.start) {
    return toInstant(addDays(userDay, 1), time, tz);
  }
  return toInstant(userDay, time, tz);
}

/** t falls in the night zone dayEnd(prev) <= t < dayStart(d) or dayEnd(d) <= t < dayStart(next). */
export function isNight(t: EpochMs, s: BoundarySettings, tz: TimeZone): boolean {
  const d = toLocal(t, tz).date;
  const prev = addDays(d, -1);
  return (
    (t >= dayEndFor(prev, s, tz) && t < dayStartFor(d, s, tz)) ||
    (t >= dayEndFor(d, s, tz) && t < dayStartFor(addDays(d, 1), s, tz))
  );
}

/** Calendar week (from the first day whose weekday == weekStart) containing t. */
export function weekOf(
  t: EpochMs,
  _s: BoundarySettings,
  tz: TimeZone,
  weekStart: Weekday,
): { weekStartDate: LocalDate; from: EpochMs; to: EpochMs } {
  const d = toLocal(t, tz).date;
  const delta = (weekdayOf(d) - weekStart + 7) % 7;
  const weekStartDate = addDays(d, -delta);
  const from = startOfLocalDate(weekStartDate, tz);
  const to = startOfLocalDate(addDays(weekStartDate, 7), tz);
  return { weekStartDate, from, to };
}

/** Night intervals within [from, to), clipped. */
export function nightIntervals(from: EpochMs, to: EpochMs, s: BoundarySettings, tz: TimeZone): Interval[] {
  const out: Interval[] = [];
  let d = addDays(toLocal(from, tz).date, -1);
  while (startOfLocalDate(d, tz) < to) {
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
  let d = addDays(toLocal(from, tz).date, -1);
  while (startOfLocalDate(d, tz) < to) {
    const a = Math.max(dayStartFor(d, s, tz), from);
    const b = Math.min(dayEndFor(d, s, tz), to);
    if (a < b) out.push({ from: a, to: b });
    d = addDays(d, 1);
  }
  return out;
}
