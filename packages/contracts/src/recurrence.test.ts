import { describe, expect, it } from 'vitest';
import {
  FlexibleRuleSchema,
  MAX_ENDS_AFTER_COUNT,
  MAX_FLEXIBLE_COUNT,
  MAX_FLEXIBLE_DURATION_MIN,
  MAX_FLEXIBLE_WINDOWS,
  MAX_RECURRENCE_EXCEPTIONS,
  MAX_RECURRENCE_INTERVAL,
  MAX_RECURRENCE_ROWS,
  MAX_SLOTS_PER_ROW,
  RecurrenceRuleSchema,
} from './recurrence.ts';
import { LocalDateSchema, TimeZoneSchema } from './primitives.ts';

const good = {
  preset: 'daily',
  freq: 'daily',
  interval: 1,
  startsOn: '2026-01-01',
  ends: { type: 'never' },
  exceptions: [],
};
const base = (over: Record<string, unknown>): Record<string, unknown> => ({ ...good, ...over });

describe('RecurrenceRuleSchema — freq-specific requirements', () => {
  it('accepts a well-formed rule', () => {
    expect(RecurrenceRuleSchema.safeParse(base({})).success).toBe(true);
  });
  it('rejects monthly without monthly', () => {
    expect(RecurrenceRuleSchema.safeParse(base({ freq: 'monthly', interval: 1 })).success).toBe(
      false,
    );
  });
  it('rejects weekly without rows', () => {
    expect(RecurrenceRuleSchema.safeParse(base({ freq: 'weekly', rows: undefined })).success).toBe(
      false,
    );
    expect(RecurrenceRuleSchema.safeParse(base({ freq: 'weekly', rows: [] })).success).toBe(false);
  });
  it('accepts weekly with a row', () => {
    expect(
      RecurrenceRuleSchema.safeParse(base({ freq: 'weekly', rows: [{ weekdays: [1], slots: [] }] }))
        .success,
    ).toBe(true);
  });
  it('rejects yearly without yearly and with impossible dates', () => {
    expect(RecurrenceRuleSchema.safeParse(base({ freq: 'yearly' })).success).toBe(false);
    expect(
      RecurrenceRuleSchema.safeParse(base({ freq: 'yearly', yearly: { month: 2, day: 30 } }))
        .success,
    ).toBe(false);
    expect(
      RecurrenceRuleSchema.safeParse(base({ freq: 'yearly', yearly: { month: 4, day: 31 } }))
        .success,
    ).toBe(false);
  });
  it('accepts yearly Feb 29 (leap day)', () => {
    expect(
      RecurrenceRuleSchema.safeParse(base({ freq: 'yearly', yearly: { month: 2, day: 29 } }))
        .success,
    ).toBe(true);
  });
  it('rejects monthly day 30 with interval 12 started in February (can never yield)', () => {
    const r = base({
      freq: 'monthly',
      interval: 12,
      monthly: { mode: 'day', day: 30 },
      startsOn: '2026-02-01',
    });
    expect(RecurrenceRuleSchema.safeParse(r).success).toBe(false);
  });
  it('accepts monthly day 30 with interval 12 started in a 30-day month', () => {
    const r = base({
      freq: 'monthly',
      interval: 12,
      monthly: { mode: 'day', day: 30 },
      startsOn: '2026-03-01',
    });
    expect(RecurrenceRuleSchema.safeParse(r).success).toBe(true);
  });
});

describe('RecurrenceRuleSchema — hard limits', () => {
  it('bounds startsOn to 1970..2200', () => {
    expect(RecurrenceRuleSchema.safeParse(base({ startsOn: '1969-12-31' })).success).toBe(false);
    expect(RecurrenceRuleSchema.safeParse(base({ startsOn: '2201-01-01' })).success).toBe(false);
    expect(RecurrenceRuleSchema.safeParse(base({ startsOn: '1970-01-01' })).success).toBe(true);
    expect(RecurrenceRuleSchema.safeParse(base({ startsOn: '2200-12-31' })).success).toBe(true);
  });
  it('bounds interval', () => {
    expect(
      RecurrenceRuleSchema.safeParse(base({ interval: MAX_RECURRENCE_INTERVAL + 1 })).success,
    ).toBe(false);
    expect(RecurrenceRuleSchema.safeParse(base({ interval: 0 })).success).toBe(false);
  });
  it('bounds exceptions', () => {
    const exceptions = Array.from(
      { length: MAX_RECURRENCE_EXCEPTIONS },
      (_, i) => `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
    );
    expect(RecurrenceRuleSchema.safeParse(base({ exceptions })).success).toBe(true);
    expect(
      RecurrenceRuleSchema.safeParse(base({ exceptions: [...exceptions, '2026-03-01'] })).success,
    ).toBe(false);
  });
  it('bounds ends.after count', () => {
    expect(
      RecurrenceRuleSchema.safeParse(base({ ends: { type: 'after', count: MAX_ENDS_AFTER_COUNT } }))
        .success,
    ).toBe(true);
    expect(
      RecurrenceRuleSchema.safeParse(
        base({ ends: { type: 'after', count: MAX_ENDS_AFTER_COUNT + 1 } }),
      ).success,
    ).toBe(false);
  });
  it('bounds rows and slots', () => {
    const rows = Array.from({ length: MAX_RECURRENCE_ROWS + 1 }, (_, i) => ({
      weekdays: [((i % 7) + 1) as 1],
      slots: [],
    }));
    expect(RecurrenceRuleSchema.safeParse(base({ freq: 'weekly', rows })).success).toBe(false);
    const slots = Array.from({ length: MAX_SLOTS_PER_ROW + 1 }, (_, i) => ({
      start: `${String(Math.min(i, 23)).padStart(2, '0')}:00`,
      end: `${String(Math.min(i + 1, 23)).padStart(2, '0')}:00`,
    }));
    expect(RecurrenceRuleSchema.safeParse(base({ slots })).success).toBe(false);
  });
});

describe('FlexibleRuleSchema — hard limits', () => {
  const flex = {
    count: 3,
    period: 'week',
    durationMin: 90,
    windows: [{ weekdays: [1, 2, 3], start: '09:00', end: '12:00' }],
    minGapDays: 0,
    startsOn: '2026-01-01',
    ends: { type: 'never' },
  };
  it('accepts a well-formed flexible rule', () => {
    expect(FlexibleRuleSchema.safeParse(flex).success).toBe(true);
  });
  it('caps count', () => {
    expect(FlexibleRuleSchema.safeParse({ ...flex, count: MAX_FLEXIBLE_COUNT }).success).toBe(true);
    expect(FlexibleRuleSchema.safeParse({ ...flex, count: MAX_FLEXIBLE_COUNT + 1 }).success).toBe(
      false,
    );
  });
  it('caps windows', () => {
    const windows = Array.from({ length: MAX_FLEXIBLE_WINDOWS + 1 }, () => ({
      weekdays: [1],
      start: '09:00',
      end: '12:00',
    }));
    expect(FlexibleRuleSchema.safeParse({ ...flex, windows }).success).toBe(false);
  });
  it('caps durationMin', () => {
    expect(
      FlexibleRuleSchema.safeParse({ ...flex, durationMin: MAX_FLEXIBLE_DURATION_MIN }).success,
    ).toBe(true);
    expect(
      FlexibleRuleSchema.safeParse({ ...flex, durationMin: MAX_FLEXIBLE_DURATION_MIN + 1 }).success,
    ).toBe(false);
  });
});

describe('primitives — calendar & timezone validity', () => {
  it('LocalDateSchema rejects impossible dates', () => {
    expect(LocalDateSchema.safeParse('2026-13-45').success).toBe(false);
    expect(LocalDateSchema.safeParse('2026-02-30').success).toBe(false);
    expect(LocalDateSchema.safeParse('2026-12-18').success).toBe(true);
  });
  it('TimeZoneSchema rejects bogus zones and accepts real ones', () => {
    expect(TimeZoneSchema.safeParse('Foo/Bar').success).toBe(false);
    expect(TimeZoneSchema.safeParse('Europe/Berlin').success).toBe(true);
    expect(TimeZoneSchema.safeParse('UTC').success).toBe(true);
  });
});
