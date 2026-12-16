import type { EpochMs, LocalDate, LocalDateTime, TimeZone } from '@prime/contracts';
import { toInstant } from './helpers.ts';

/** Resolve a floating local datetime to an instant in the viewer's TZ. */
export function resolveLocalDateTime(ldt: LocalDateTime, tz: TimeZone): EpochMs {
  return Temporal.PlainDateTime.from(ldt)
    .toZonedDateTime(tz, { disambiguation: 'compatible' })
    .epochMilliseconds;
}

/** Date-only deadline → 23:59 of that calendar date. */
export function resolveDeadlineForDate(date: LocalDate, tz: TimeZone): EpochMs {
  return toInstant(date, '23:59', tz);
}