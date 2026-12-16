// Locale "Auto (from browser)" option: hour12/weekStart `null` means auto
// (browser locale); an explicit choice is stored and stops detection.
import type { TimeZone, Weekday } from '@prime/contracts';

export type Hour12Choice = 'auto' | 'hour24' | 'hour12';
export type WeekStartChoice = 'auto' | Weekday;

export function hour12ToPatch(value: Hour12Choice): { hour12: boolean | null } {
  return { hour12: value === 'auto' ? null : value === 'hour12' };
}

export function weekStartToPatch(value: WeekStartChoice): { weekStart: Weekday | null } {
  return { weekStart: value === 'auto' ? null : value };
}

export function patchToHour12(value: boolean | null): Hour12Choice {
  if (value == null) return 'auto';
  return value ? 'hour12' : 'hour24';
}

export function patchToWeekStart(value: Weekday | null): WeekStartChoice {
  return value ?? 'auto';
}

export interface TimezoneOption {
  id: TimeZone;
  /** "Europe/Berlin (UTC+01:00)" */
  label: string;
  offset: string;
}

/** Current UTC offset for a zone, e.g. "+01:00". */
function offsetFor(tz: string): string {
  try {
    const z = Temporal.Now.instant().toZonedDateTimeISO(tz);
    return z.offset;
  } catch {
    return '+00:00';
  }
}

let cached: TimezoneOption[] | null = null;

/** All IANA zones (Intl.supportedValuesOf when available) with live offsets, sorted. */
export function timezoneOptions(): TimezoneOption[] {
  if (cached) return cached;
  const ids = Intl.supportedValuesOf
    ? (Intl.supportedValuesOf('timeZone') as string[])
    : ['UTC', 'Europe/Berlin', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Asia/Kolkata', 'Asia/Tokyo', 'Australia/Sydney'];
  cached = ids
    .map((id) => {
      const offset = offsetFor(id);
      return { id: id as TimeZone, offset, label: `${id} (UTC${offset})` };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
  return cached;
}
