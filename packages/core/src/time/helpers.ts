import type { EpochMs, LocalDate, LocalTime, TimeZone, Weekday } from '@prime/contracts';

/** Add `n` days to a local date. */
export function addDays(date: LocalDate, n: number): LocalDate {
  return Temporal.PlainDate.from(date).add({ days: n }).toString();
}

/** Whole days from `from` to `to` (positive if `to` is later). */
export function diffDays(from: LocalDate, to: LocalDate): number {
  return Math.round(Temporal.PlainDate.from(to).since(Temporal.PlainDate.from(from)).total('day'));
}

/** ISO weekday, 1=Mon … 7=Sun. */
export function weekdayOf(date: LocalDate): Weekday {
  return Temporal.PlainDate.from(date).dayOfWeek as Weekday;
}

export function compare(a: LocalDate, b: LocalDate): -1 | 0 | 1 {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Validate + normalize a date string. Throws on invalid input. */
export function parseDate(s: string): LocalDate {
  return Temporal.PlainDate.from(s).toString();
}

/** Validate + normalize an 'HH:MM' time string. */
export function parseTime(s: string): LocalTime {
  return Temporal.PlainTime.from(s).toString().slice(0, 5) as LocalTime;
}

/** Canonical 'YYYY-MM-DD' string. */
export function formatDate(date: LocalDate): LocalDate {
  return date;
}

/** Wall-clock instant of `date` at `time` in `tz` (DST gap → shifted later). */
export function toInstant(date: LocalDate, time: LocalTime, tz: TimeZone): EpochMs {
  return Temporal.PlainDateTime.from(`${date}T${time}`)
    .toZonedDateTime(tz, { disambiguation: 'compatible' })
    .epochMilliseconds;
}

/** Wall-clock date + time of an instant in `tz`. */
export function toLocal(t: EpochMs, tz: TimeZone): { date: LocalDate; time: LocalTime } {
  const zdt = Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz);
  return {
    date: zdt.toPlainDate().toString(),
    time: zdt.toPlainTime().toString().slice(0, 5) as LocalTime,
  };
}

/** Instant of `date` @ 00:00 in `tz`. */
export function startOfLocalDate(date: LocalDate, tz: TimeZone): EpochMs {
  return toInstant(date, '00:00', tz);
}

/** Round an instant down to a minute boundary. */
export function floorTo(t: EpochMs, min: number): EpochMs {
  const step = min * 60000;
  return t - (t % step);
}

/** Round an instant up to a minute boundary. */
export function ceilTo(t: EpochMs, min: number): EpochMs {
  const step = min * 60000;
  const r = t % step;
  return r === 0 ? t : t + (step - r);
}