// Clock for the calendar: fixture mode freezes "now" at the sample reference
// time so renders (now line, elapsed) match the sample data; otherwise real
// time, refreshed on an interval.
import { useEffect, useState } from 'react';

/** Sample reference "now": Wed 16 Dec 2026 15:12 Europe/Berlin. */
const FIXTURE_NOW = Temporal.ZonedDateTime.from({
  timeZone: 'Europe/Berlin',
  year: 2026,
  month: 12,
  day: 16,
  hour: 15,
  minute: 12,
}).epochMilliseconds;

export function calendarNow(): number {
  if (import.meta.env.VITE_FIXTURES === '1') return FIXTURE_NOW;
  return Date.now();
}

/** Re-rendering now-clock (30s default; 1s while a timer runs). */
export function useCalendarNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => calendarNow());
  useEffect(() => {
    const id = setInterval(() => setNow(calendarNow()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
