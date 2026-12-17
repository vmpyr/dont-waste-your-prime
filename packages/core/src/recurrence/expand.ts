import type {
  FlexibleRule,
  LocalDate,
  RecurrenceRule,
  ScheduleSegment,
  Slot,
  Weekday,
} from '@prime/contracts';
import { addDays, diffDays, weekdayOf } from '../time/helpers.ts';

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

function nthDateOfMonth(
  year: number,
  month: number,
  nth: 1 | 2 | 3 | 4 | -1,
  wd: Weekday,
): LocalDate | null {
  const first = Temporal.PlainDate.from(`${year}-${padMonth(month)}-01`);
  if (nth === -1) {
    const last = lastOfMonth(first.toString());
    const delta = (weekdayOf(last) - wd + 7) % 7;
    return addDays(last, -delta);
  }
  const delta = (wd - first.dayOfWeek + 7) % 7;
  return addDays(first.toString(), delta + (nth - 1) * 7);
}

/** Hard cap on generated candidate steps per expansion call. Combined with the
 * skip-ahead it only trips on malformed/stored rules, but it guarantees
 * `expandDates`/`expandFlexiblePeriods` always terminate.*/
const MAX_STEPS = 10_000;

export interface Candidate {
  date: LocalDate;
  slots: Slot[];
}

/**
 * Yield candidate (date, slots) in ascending order starting at the rule's
 * startsOn, respecting freq + interval + pattern. Exceptions and `ends` are
 * applied by `expandDates`. The generator skips ahead to the first aligned
 * candidate on/after `matchFrom` so rules with old startsOn do not walk year by
 * year; it stops by itself once its internal cursor passes a hard step budget.
 */
function* generateCandidates(
  rule: RecurrenceRule,
  weekStart: Weekday,
  matchFrom: LocalDate,
): Generator<Candidate> {
  switch (rule.freq) {
    case 'daily': {
      const interval = rule.interval;
      const slots = rule.slots ?? [];
      const days = diffDays(rule.startsOn, matchFrom);
      // First grid date on/after `matchFrom`: startsOn + k*interval.
      const k = days > 0 ? Math.ceil(days / interval) : 0;
      let d = addDays(rule.startsOn, k * interval);
      for (let steps = 0; ; steps++) {
        if (steps > MAX_STEPS) return;
        yield { date: d, slots };
        d = addDays(d, interval);
      }
    }
    case 'weekly': {
      const rows = rule.rows ?? [];
      if (rows.length === 0) return;
      const wds = new Set(rows.flatMap((r) => r.weekdays));
      const week0 = startOfWeek(rule.startsOn, weekStart);
      const blockDays = rule.interval * 7;
      const days = diffDays(week0, matchFrom);
      // First interval-block whose window reaches `matchFrom`.
      const block = days > 0 ? Math.floor(days / blockDays) : 0;
      let week = addDays(week0, block * blockDays);
      for (let steps = 0; ; steps++) {
        if (steps > MAX_STEPS) return;
        for (let i = 0; i < 7; i++) {
          const date = addDays(week, i);
          if (date < rule.startsOn) continue;
          if (date < matchFrom) continue;
          const wd = weekdayOf(date);
          if (!wds.has(wd)) continue;
          const row = rows.find((r) => r.weekdays.includes(wd));
          if (row) yield { date, slots: row.slots };
        }
        week = addDays(week, blockDays);
      }
    }
    case 'monthly': {
      const m = rule.monthly;
      if (m == null) return;
      const slots = rule.slots ?? [];
      const startsY = Number(rule.startsOn.slice(0, 4));
      const startsMo = Number(rule.startsOn.slice(5, 7));
      const fromY = Number(matchFrom.slice(0, 4));
      const fromMo = Number(matchFrom.slice(5, 7));
      // First month on/after `matchFrom`'s month for the interval grid.
      const monthsBetween = (fromY - startsY) * 12 + (fromMo - startsMo);
      const block = monthsBetween > 0 ? Math.ceil(monthsBetween / rule.interval) : 0;
      let y = startsY;
      let mo = startsMo + block * rule.interval;
      y += Math.floor((mo - 1) / 12);
      mo = ((mo - 1) % 12) + 1;
      for (let steps = 0; ; steps++) {
        if (steps > MAX_STEPS) return;
        let date: LocalDate | null = null;
        if (m.mode === 'day') {
          const cand = `${y}-${padMonth(mo)}-${padMonth(m.day)}`;
          if (isValidDate(cand)) date = cand;
        } else {
          date = nthDateOfMonth(y, mo, m.nth, m.weekday);
        }
        if (date && date >= rule.startsOn && date >= matchFrom) yield { date, slots };
        mo += rule.interval;
        y += Math.floor((mo - 1) / 12);
        mo = ((mo - 1) % 12) + 1;
      }
    }
    case 'yearly': {
      const yr = rule.yearly;
      if (yr == null) return;
      const slots = rule.slots ?? [];
      const startsY = Number(rule.startsOn.slice(0, 4));
      const fromY = Number(matchFrom.slice(0, 4));
      let y = startsY;
      if (fromY > startsY)
        y = startsY + Math.ceil((fromY - startsY) / rule.interval) * rule.interval;
      for (let steps = 0; ; steps++) {
        if (steps > MAX_STEPS) return;
        const cand = `${y}-${padMonth(yr.month)}-${padMonth(yr.day)}`;
        if (isValidDate(cand) && cand >= rule.startsOn && cand >= matchFrom)
          yield { date: cand, slots };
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
): Candidate[] {
  const out: Candidate[] = [];
  const exceptions = new Set(rule.exceptions);
  // `ends.after` counts occurrences from startsOn; seed it with the non-excepted
  // candidates before `from` so a skip-ahead does not reset the total.
  let count = 0;
  if (rule.ends.type === 'after') {
    let steps = 0;
    for (const cand of generateCandidates(rule, weekStart, rule.startsOn)) {
      if (++steps > MAX_STEPS) break;
      if (cand.date >= from) break;
      if (!exceptions.has(cand.date)) count++;
    }
  }

  for (const cand of generateCandidates(rule, weekStart, from)) {
    if (cand.date > to) break;
    if (exceptions.has(cand.date)) continue;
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
  // Skip ahead to the first period overlapping `from`; seed `ends.after` with
  // the number of periods before it.
  let cursor: LocalDate;
  let preCount = 0;
  if (rule.period === 'day') {
    const days = diffDays(rule.startsOn, from);
    cursor = days > 0 ? addDays(rule.startsOn, days) : rule.startsOn;
    if (days > 0) preCount = days;
  } else if (rule.period === 'week') {
    const week0 = startOfWeek(rule.startsOn, weekStart);
    const days = diffDays(week0, from);
    const blocks = days > 0 ? Math.floor(days / 7) : 0;
    cursor = addDays(week0, blocks * 7);
    if (blocks > 0) preCount = blocks;
  } else {
    const first0 = firstOfMonth(rule.startsOn);
    const fromFirst = firstOfMonth(from);
    const months =
      (Number(fromFirst.slice(0, 4)) - Number(first0.slice(0, 4))) * 12 +
      (Number(fromFirst.slice(5, 7)) - Number(first0.slice(5, 7)));
    cursor = months > 0 ? addMonths(first0, months) : first0;
    if (months > 0) preCount = months;
  }

  let n = rule.ends.type === 'after' ? preCount : 0;
  let steps = 0;
  for (;;) {
    if (++steps > MAX_STEPS) break;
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
): Candidate[] {
  const far = Temporal.PlainDate.from(fromDate).add({ years: 10 }).toString();
  return expandDates(rule, fromDate, far, weekStart).slice(0, n);
}

/** Period key for a given date: 'D:…' | 'W:<week start>' | 'M:YYYY-MM'. */
export function periodKeyFor(
  date: LocalDate,
  period: FlexibleRule['period'],
  weekStart: Weekday,
): string {
  if (period === 'day') return `D:${date}`;
  if (period === 'week') return `W:${startOfWeek(date, weekStart)}`;
  return `M:${date.slice(0, 7)}`;
}

/** The schedule segment effective for `date` (latest effectiveFrom <= date). */
export function segmentFor(segments: ScheduleSegment[], date: LocalDate): ScheduleSegment | null {
  let best: ScheduleSegment | null = null;
  for (const seg of segments) {
    if (seg.effectiveFrom <= date && (best === null || seg.effectiveFrom > best.effectiveFrom))
      best = seg;
  }
  return best;
}
