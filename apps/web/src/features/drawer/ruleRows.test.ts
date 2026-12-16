// Tests: the rule-rows editor's pure logic produces valid RecurrenceRules
// and flags the rule-row validation cases.
import { describe, expect, it } from 'vitest';
import { RecurrenceRuleSchema, type RecurrenceRow } from '@prime/contracts';
import {
  buildAdvancedRule,
  overlappingSlots,
  rowsHaveErrors,
  validateRows,
} from './recurrence.ts';

const startsOn = '2026-12-16';

describe('buildAdvancedRule', () => {
  it('assembles a valid RecurrenceRule from rows', () => {
    const rows: RecurrenceRow[] = [
      { weekdays: [1, 2], slots: [{ start: '14:00', end: '15:00' }] },
      { weekdays: [3], slots: [{ start: '16:00', end: '17:00' }, { start: '22:00', end: '23:00' }] },
    ];
    const rule = buildAdvancedRule(rows, {
      interval: 2,
      startsOn,
      ends: { type: 'never' },
      exceptions: [],
    });
    const parsed = RecurrenceRuleSchema.safeParse(rule);
    expect(parsed.success).toBe(true);
    expect(rule).toMatchObject({ preset: 'advanced', freq: 'weekly', interval: 2, startsOn });
    if (parsed.success) {
      expect(parsed.data.rows).toHaveLength(2);
      expect(parsed.data.rows?.[0]?.weekdays).toEqual([1, 2]);
      expect(parsed.data.rows?.[1]?.slots).toHaveLength(2);
    }
  });

  it('carries ends + exceptions through', () => {
    const rule = buildAdvancedRule([{ weekdays: [5], slots: [] }], {
      interval: 1,
      startsOn,
      ends: { type: 'after', count: 10 },
      exceptions: ['2026-12-25'],
    });
    expect(RecurrenceRuleSchema.safeParse(rule).success).toBe(true);
    expect(rule.ends).toEqual({ type: 'after', count: 10 });
    expect(rule.exceptions).toContain('2026-12-25');
  });
});

describe('validateRows', () => {
  it('flags a row with no weekdays', () => {
    const errors = validateRows([{ weekdays: [], slots: [{ start: '09:00', end: '10:00' }] }]);
    expect(errors[0]?.weekdayRequired).toBe(true);
    expect(rowsHaveErrors([{ weekdays: [], slots: [] }])).toBe(true);
  });

  it('flags a slot whose end is before its start', () => {
    const rows: RecurrenceRow[] = [{ weekdays: [1], slots: [{ start: '15:00', end: '14:00' }] }];
    expect(validateRows(rows)[0]?.slotErrors).toEqual([true]);
    expect(rowsHaveErrors(rows)).toBe(true);
  });

  it('accepts valid rows', () => {
    const rows: RecurrenceRow[] = [
      { weekdays: [1, 3], slots: [{ start: '07:15', end: '07:45' }] },
      { weekdays: [5], slots: [] },
    ];
    expect(rowsHaveErrors(rows)).toBe(false);
  });

  it('detects overlapping slots within one row (non-blocking warning)', () => {
    expect(overlappingSlots([{ start: '16:00', end: '17:00' }, { start: '16:30', end: '17:30' }])).toBe(true);
    expect(overlappingSlots([{ start: '16:00', end: '16:30' }, { start: '17:00', end: '17:30' }])).toBe(false);
  });
});
