import type {
  FlexibleRule,
  LocalDate,
  RecurrenceRule,
  ScheduleSegment,
  Slot,
  Weekday,
} from '@prime/contracts';
import { addDays, weekdayOf } from '../time/helpers.ts';

const PAD = (n: number) => String(n).padStart(2, '0');

function isValidDate(s: string): boolean {
  try {
    Temporal.PlainDate.from(s);
    return true;
  } catch {
    return false;
  }
}

function padMonth(m: number): string {
  return PAD(m);
}

function startOfWeek(date: LocalDate, weekStart: Weekday): LocalDate {
  const delta = (weekdayOf(date) - weekStart + 7) % 7;
  return addDays(date, -delta);
}

function firstOfMonth(date: LocalDate): LocalDate {
  return `${date.slice(0, 7)}-01`;
}

function lastOfMonth(date: LocalDate): LocalDate {
  const first = Temporal.PlainDate.from(firstOfMonth(date));
  return first.add({ months: 1 }).add({ days: -1 }).toString();
}

function addMonths(date: LocalDate, n: number): LocalDate {
  return Temporal.PlainDate.from(date).add({ months: n }).toString();
}

function nthDateOfMonth(year: number, month: number, nth: 1 | 2 | 3 | 4 | -1, wd: Weekday): LocalDate | null {
  const first = Temporal.PlainDate.from(`${year}-${padMonth(month)}-01`);
  if (nth === -1) {
    const last = lastOfMonth(first.toString());
    const delta = (weekdayOf(last) - wd + 7) % 7;
    return addDays(last, -delta);
  }
  const delta = (wd - first.dayOfWeek + 7) % 7;
  return addDays(first.toString(), delta + (nth - 1) * 7);
}

/**
 * Yield candidate (date, slots) in ascending order starting at the rule's
 * startsOn, respecting freq + interval + pattern. Exceptions and `ends` are
 * applied by `expandDates`.
 */
function* generateCandidates(rule: RecurrenceRule, weekStart: Weekday): Generator<{ date: LocalDate; slots: Slot[] }> {
  switch (rule.freq) {
    case 'daily': {
      let d = rule.startsOn;
      const slots = rule.slots ?? [];
      for (;;) {
        yield { date: d, slots };
        d = addDays(d, rule.interval);
      }
    }
    case 'weekly': {
      const rows = rule.rows ?? [];
      let week = startOfWeek(rule.startsOn, weekStart);
      for (;;) {
        for (let i = 0; i < 7; i++) {
          const date = addDays(week, i);
          if (date < rule.startsOn) continue;
          const wd = weekdayOf(date);
          const row = rows.find((r) => r.weekdays.includes(wd));
          if (row) yield { date, slots: row.slots };
        }
        week = addDays(week, rule.interval * 7);
      }
    }
    case 'monthly': {
      const m = rule.monthly;
      let y = Number(rule.startsOn.slice(0, 4));
      let mo = Number(rule.startsOn.slice(5, 7));
      const slots = rule.slots ?? [];
      for (;;) {
        let date: LocalDate | null = null;
        if (m?.mode === 'day') {
          const cand = `${y}-${padMonth(mo)}-${padMonth(m.day)}`;
          if (isValidDate(cand) && cand >= rule.startsOn) date = cand;
        } else if (m?.mode === 'nth') {
          date = nthDateOfMonth(y, mo, m.nth, m.weekday);
          if (date && date < rule.startsOn) date = null;
        }
        if (date) yield { date, slots };
        mo += rule.interval;
        y += Math.floor((mo - 1) / 12);
        mo = ((mo - 1) % 12) + 1;
      }
    }
    case 'yearly': {
      const yr = rule.yearly;
      let y = Number(rule.startsOn.slice(0, 4));
      const slots = rule.slots ?? [];
      for (;;) {
        const cand = `${y}-${padMonth(yr?.month ?? 1)}-${padMonth(yr?.day ?? 1)}`;
        if (isValidDate(cand) && cand >= rule.startsOn) yield { date: cand, slots };
        y += rule.interval;
      }
    }
  }
}

/** Expand occurrence dates (with slots) in [from, to], respecting ends + exceptions. */
export function expandDates(
  rule: RecurrenceRule,
  from: LocalDate,
  to: LocalDate,
  weekStart: Weekday = 1,
): { date: LocalDate; slots: Slot[] }[] {
  const out: { date: LocalDate; slots: Slot[] }[] = [];
  let count = 0;
  for (const cand of generateCandidates(rule, weekStart)) {
    if (cand.date > to) break;
    if (rule.exceptions.includes(cand.date)) continue;
    if (rule.ends.type === 'on' && cand.date > rule.ends.date) break;
    count++;
    if (rule.ends.type === 'after' && count > rule.ends.count) break;
    if (cand.date >= from) out.push(cand);
  }
  return out;
}

/** Periods (day/week/month) of a flexible rule overlapping [from, to]. */
export function expandFlexiblePeriods(
  rule: FlexibleRule,
  from: LocalDate,
  to: LocalDate,
  weekStart: Weekday,
): { periodKey: string; from: LocalDate; to: LocalDate }[] {
  const out: { periodKey: string; from: LocalDate; to: LocalDate }[] = [];
  let cursor: LocalDate;
  if (rule.period === 'day') cursor = rule.startsOn;
  else if (rule.period === 'week') cursor = startOfWeek(rule.startsOn, weekStart);
  else cursor = firstOfMonth(rule.startsOn);

  let n = 0;
  for (;;) {
    const p = periodAt(cursor, rule.period, weekStart);
    if (p.from > to) break;
    if (rule.ends.type === 'on' && p.from > rule.ends.date) break;
    n++;
    if (rule.ends.type === 'after' && n > rule.ends.count) break;
    if (p.to >= from && p.from <= to) out.push(p);
    cursor = nextPeriodStart(cursor, rule.period);
  }
  return out;
}

function periodAt(
  cursor: LocalDate,
  period: FlexibleRule['period'],
  weekStart: Weekday,
): { periodKey: string; from: LocalDate; to: LocalDate } {
  if (period === 'day') return { periodKey: `D:${cursor}`, from: cursor, to: cursor };
  if (period === 'week') {
    const ws = startOfWeek(cursor, weekStart);
    return { periodKey: `W:${ws}`, from: ws, to: addDays(ws, 6) };
  }
  const first = firstOfMonth(cursor);
  return { periodKey: `M:${cursor.slice(0, 7)}`, from: first, to: lastOfMonth(cursor) };
}

function nextPeriodStart(cursor: LocalDate, period: FlexibleRule['period']): LocalDate {
  if (period === 'day') return addDays(cursor, 1);
  if (period === 'week') return addDays(cursor, 7);
  return addMonths(cursor, 1);
}

/** Next `n` occurrences on/after fromDate. */
export function nextOccurrences(
  rule: RecurrenceRule,
  fromDate: LocalDate,
  n: number,
  weekStart: Weekday = 1,
): { date: LocalDate; slots: Slot[] }[] {
  const far = Temporal.PlainDate.from(fromDate).add({ years: 10 }).toString();
  return expandDates(rule, fromDate, far, weekStart).slice(0, n);
}

/** Period key for a given date: 'D:…' | 'W:<week start>' | 'M:YYYY-MM'. */
export function periodKeyFor(date: LocalDate, period: FlexibleRule['period'], weekStart: Weekday): string {
  if (period === 'day') return `D:${date}`;
  if (period === 'week') return `W:${startOfWeek(date, weekStart)}`;
  return `M:${date.slice(0, 7)}`;
}

/** The schedule segment effective for `date` (latest effectiveFrom <= date). */
export function segmentFor(segments: ScheduleSegment[], date: LocalDate): ScheduleSegment | null {
  let best: ScheduleSegment | null = null;
  for (const seg of segments) {
    if (seg.effectiveFrom <= date && (best === null || seg.effectiveFrom > best.effectiveFrom)) best = seg;
  }
  return best;
}