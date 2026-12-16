// Pure recurrence helpers for the rule editors (testable without React).
// Mirrors rule semantics; the advanced builder assembles a RecurrenceRule
// from rule rows so the server's expansion stays the source of truth.
import type {
  Ends,
  LocalDate,
  RecurrenceRule,
  RecurrenceRow,
  Slot,
  Weekday,
} from '@prime/contracts';
import { formatLocalTime } from '@prime/core/format';

export interface RowErrors {
  weekdayRequired: boolean;
  slotErrors: boolean[];
}

/** Validate rule rows: every row needs ≥1 weekday; every slot needs end > start. */
export function validateRows(rows: RecurrenceRow[]): RowErrors[] {
  return rows.map((row) => ({
    weekdayRequired: row.weekdays.length === 0,
    slotErrors: row.slots.map((s) => s.end <= s.start),
  }));
}

/** True when rows have errors that block saving. */
export function rowsHaveErrors(rows: RecurrenceRow[]): boolean {
  return validateRows(rows).some((e) => e.weekdayRequired || e.slotErrors.some(Boolean));
}

/** Overlapping slots within one row (non-blocking warning). */
export function overlappingSlots(slots: Slot[]): boolean {
  const sorted = [...slots].sort((a, b) => (a.start < b.start ? -1 : 1));
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    if (prev && cur && cur.start < prev.end) return true;
  }
  return false;
}

export interface AdvancedRuleOptions {
  interval: number;
  startsOn: LocalDate;
  ends: Ends;
  exceptions: LocalDate[];
}

/** Assemble an 'advanced' weekly rule from rule rows. */
export function buildAdvancedRule(rows: RecurrenceRow[], opts: AdvancedRuleOptions): RecurrenceRule {
  return {
    preset: 'advanced',
    freq: 'weekly',
    interval: opts.interval,
    rows,
    startsOn: opts.startsOn,
    ends: opts.ends,
    exceptions: opts.exceptions,
  };
}

const WEEKDAY_LETTERS: Record<Weekday, string> = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
  7: 'Sun',
};

/** "Mon, Wed · 14:00–15:00" summary for the Repeat/When row. */
export function rowsSummary(rows: RecurrenceRow[]): string {
  if (rows.length === 0) return '';
  const first = rows[0];
  if (!first) return '';
  const days = first.weekdays.map((w) => WEEKDAY_LETTERS[w]).join(', ');
  const slot = first.slots[0];
  const time = slot ? `${formatLocalTime(slot.start)}–${formatLocalTime(slot.end)}` : '';
  return [days, time].filter(Boolean).join(' · ');
}

/** Extract editable state from an existing rule (edit mode). */
export function ruleToRows(rule: RecurrenceRule | null | undefined): RecurrenceRow[] {
  if (!rule) return [{ weekdays: [], slots: [] }];
  if (rule.rows && rule.rows.length > 0) {
    return rule.rows.map((r) => ({ weekdays: [...r.weekdays], slots: r.slots.map((s) => ({ ...s })) }));
  }
  // Single-row views of non-weekly presets: weekdays from the rule shape.
  const weekdays = weeklyWeekdays(rule);
  return [{ weekdays, slots: rule.slots?.map((s) => ({ ...s })) ?? [] }];
}

function weeklyWeekdays(rule: RecurrenceRule): Weekday[] {
  if (rule.freq === 'weekly' && rule.rows?.length) return rule.rows[0]?.weekdays ?? [];
  if (rule.freq === 'daily') return [1, 2, 3, 4, 5, 6, 7];
  return [];
}

export function defaultEnds(): Ends {
  return { type: 'never' };
}

export function parseEnds(end?: Ends | null): Ends {
  if (!end) return { type: 'never' };
  return end;
}

// ---- in-place rule mutations (compact event builder) ----------------------

export function setRuleInterval(rule: RecurrenceRule, interval: number): RecurrenceRule {
  return { ...rule, interval };
}

export function setRuleFreq(rule: RecurrenceRule, freq: RecurrenceRule['freq']): RecurrenceRule {
  return { ...rule, freq, preset: 'advanced', rows: undefined, monthly: undefined, yearly: undefined };
}

export function setRuleWeekdays(rule: RecurrenceRule, weekdays: Weekday[]): RecurrenceRule {
  const rows = rule.rows?.length ? rule.rows : [{ weekdays: [], slots: rule.slots ?? [] }];
  return { ...rule, freq: 'weekly', preset: 'advanced', rows: rows.map((r, i) => (i === 0 ? { ...r, weekdays } : r)) };
}

export function setRuleEnds(rule: RecurrenceRule, ends: Ends): RecurrenceRule {
  return { ...rule, ends };
}

export function setRuleStartsOn(rule: RecurrenceRule, startsOn: LocalDate): RecurrenceRule {
  return { ...rule, startsOn };
}

export function toggleRuleException(rule: RecurrenceRule, date: LocalDate): RecurrenceRule {
  const has = rule.exceptions.includes(date);
  return {
    ...rule,
    exceptions: has ? rule.exceptions.filter((d) => d !== date) : [...rule.exceptions, date],
  };
}
