import type { EpochMs, LocalDate, LocalTime, TimeZone } from '@prime/contracts';

const DAY_ABBR = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const MONTH_ABBR = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function hhmm(t: EpochMs, tz: TimeZone): { h: number; m: number } {
  const z = Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz);
  return { h: z.hour, m: z.minute };
}

/** '14:00' or '2:00 PM'. */
export function formatTime(t: EpochMs, tz: TimeZone, hour12 = false): string {
  const { h, m } = hhmm(t, tz);
  if (hour12) {
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${pad2(m)} ${h < 12 ? 'AM' : 'PM'}`;
  }
  return `${pad2(h)}:${pad2(m)}`;
}

/** '14:00–15:00' (en dash). */
export function formatRange(start: EpochMs, end: EpochMs, tz: TimeZone, hour12 = false): string {
  return `${formatTime(start, tz, hour12)}\u2013${formatTime(end, tz, hour12)}`;
}

/** '1h 30m' | '45m' | '2h'. */
export function formatDuration(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (r === 0) return `${h}h`;
  return `${h}h ${r}m`;
}

/** Parse '90' | '1.5h' | '1h30m' | '1h 30m' | '45m' → minutes, or null. */
export function parseDuration(str: string): number | null {
  const s = str.trim();
  if (s === '') return null;
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  const cleaned = s
    .replace(/(\d+(?:\.\d+)?)\s*h/gi, '')
    .replace(/(\d+)\s*m/gi, '')
    .trim();
  if (cleaned !== '') return null;
  const h = s.match(/(\d+(?:\.\d+)?)\s*h/i);
  const m = s.match(/(\d+)\s*m/i);
  const hours = h ? parseFloat(h[1] ?? '0') : 0;
  const mins = m ? parseInt(m[1] ?? '0', 10) : 0;
  return Math.round(hours * 60 + mins);
}

/** 'now' | 'in 5m' | 'in 2h' | 'Tue 11:00'. */
export function formatRelative(t: EpochMs, now: EpochMs, tz: TimeZone): string {
  const mins = Math.round((t - now) / 60000);
  const tDate = localDateOf(t, tz);
  const nowDate = localDateOf(now, tz);
  if (mins < 0) {
    return tDate === nowDate ? formatTime(t, tz) : `${formatDayLabel(tDate)} ${formatTime(t, tz)}`;
  }
  if (mins < 60) return mins <= 1 ? 'now' : `in ${mins}m`;
  if (mins < 24 * 60) return `in ${Math.floor(mins / 60)}h`;
  return `${formatDayLabel(tDate)} ${formatTime(t, tz)}`;
}

/** 'Wed 16 Dec'. */
export function formatDayLabel(date: LocalDate): string {
  const d = Temporal.PlainDate.from(date);
  return `${DAY_ABBR[d.dayOfWeek - 1]} ${d.day} ${MONTH_ABBR[d.month - 1]}`;
}

/** '14:00' or '2:00 PM' from a LocalTime. */
export function formatLocalTime(lt: LocalTime, hour12 = false): string {
  const [hh, mm] = lt.split(':');
  const h = parseInt(hh as string, 10);
  const m = parseInt(mm as string, 10);
  if (hour12) {
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${pad2(m)} ${h < 12 ? 'AM' : 'PM'}`;
  }
  return `${pad2(h)}:${pad2(m)}`;
}

/** '1st', '2nd', '3rd', '4th'… */
export function ordinal(n: number): string {
  const abs = Math.abs(n);
  const mod100 = abs % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  const last = abs % 10;
  const suf = last === 1 ? 'st' : last === 2 ? 'nd' : last === 3 ? 'rd' : 'th';
  return `${n}${suf}`;
}

function localDateOf(t: EpochMs, tz: TimeZone): LocalDate {
  return Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz).toPlainDate().toString();
}