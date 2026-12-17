import { describe, expect, it } from 'vitest';
import type { RecurrenceRule, ScheduleSegment } from '@prime/contracts';
import {
  expandDates,
  expandFlexiblePeriods,
  nextOccurrences,
  periodKeyFor,
  segmentFor,
} from './expand.ts';

const dates = (rule: RecurrenceRule, from: string, to: string, weekStart: 1 | 7 = 1) =>
  expandDates(rule, from, to, weekStart).map((d) => d.date);

const base = (over: Partial<RecurrenceRule>): RecurrenceRule => ({
  preset: 'daily',
  freq: 'daily',
  interval: 1,
  startsOn: '2026-01-01',
  ends: { type: 'never' },
  exceptions: [],
  ...over,
});

describe('expandDates — daily & interval', () => {
  it('daily', () => {
    expect(dates(base({}), '2026-01-01', '2026-01-05')).toEqual([
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
      '2026-01-04',
      '2026-01-05',
    ]);
  });

  it('every N days', () => {
    expect(dates(base({ freq: 'daily', interval: 2 }), '2026-01-01', '2026-01-10')).toEqual([
      '2026-01-01',
      '2026-01-03',
      '2026-01-05',
      '2026-01-07',
      '2026-01-09',
    ]);
  });

  it('interval weeks anchored on the week containing startsOn', () => {
    const r = base({
      freq: 'weekly',
      interval: 2,
      rows: [{ weekdays: [1], slots: [] }],
      startsOn: '2026-12-14',
    });
    expect(dates(r, '2026-12-14', '2027-01-30')).toEqual([
      '2026-12-14',
      '2026-12-28',
      '2027-01-11',
      '2027-01-25',
    ]);
  });

  it('does not generate dates before startsOn within the start week', () => {
    // startsOn Tuesday 2026-12-15; week start Monday 12-14 must be excluded
    // rows = [Mon, Tue]; only Tue 12-15 is on/after startsOn (12-16 is Wed, not in rows)
    const r = base({
      freq: 'weekly',
      interval: 1,
      rows: [{ weekdays: [1, 2], slots: [] }],
      startsOn: '2026-12-15',
    });
    expect(dates(r, '2026-12-14', '2026-12-16')).toEqual(['2026-12-15']);
  });
});

describe('expandDates — monthly', () => {
  it('day 29-31 skipped in short months', () => {
    const r = base({ freq: 'monthly', monthly: { mode: 'day', day: 31 }, startsOn: '2026-01-31' });
    expect(dates(r, '2026-01-31', '2026-06-01')).toEqual([
      '2026-01-31',
      '2026-03-31',
      '2026-05-31',
    ]);
  });

  it('day 30 skips February', () => {
    const r = base({ freq: 'monthly', monthly: { mode: 'day', day: 30 }, startsOn: '2026-01-30' });
    expect(dates(r, '2026-01-30', '2026-05-01')).toEqual([
      '2026-01-30',
      '2026-03-30',
      '2026-04-30',
    ]);
  });

  it('nth -1 = last weekday of month', () => {
    const r = base({
      freq: 'monthly',
      monthly: { mode: 'nth', nth: -1, weekday: 1 },
      startsOn: '2026-01-01',
    });
    expect(dates(r, '2026-01-01', '2026-03-31')).toEqual([
      '2026-01-26',
      '2026-02-23',
      '2026-03-30',
    ]);
  });

  it('nth 2 = second weekday of month', () => {
    const r = base({
      freq: 'monthly',
      monthly: { mode: 'nth', nth: 2, weekday: 5 },
      startsOn: '2026-01-01',
    });
    expect(dates(r, '2026-01-01', '2026-02-28')).toEqual(['2026-01-09', '2026-02-13']);
  });
});

describe('expandDates — yearly & leap year', () => {
  it('Feb 29 skipped in non-leap years', () => {
    const r = base({ freq: 'yearly', yearly: { month: 2, day: 29 }, startsOn: '2024-02-29' });
    expect(dates(r, '2024-02-29', '2028-03-01')).toEqual(['2024-02-29', '2028-02-29']);
  });

  it('ordinary yearly date', () => {
    const r = base({ freq: 'yearly', yearly: { month: 3, day: 14 }, startsOn: '2024-03-14' });
    expect(dates(r, '2024-03-14', '2026-12-31')).toEqual([
      '2024-03-14',
      '2025-03-14',
      '2026-03-14',
    ]);
  });
});

describe('expandDates — ends & exceptions', () => {
  it('ends.after counts generated dates (not slots)', () => {
    const r = base({ ends: { type: 'after', count: 5 } });
    expect(dates(r, '2026-01-01', '2026-01-10')).toEqual([
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
      '2026-01-04',
      '2026-01-05',
    ]);
  });

  it('exceptions are excluded and do not count toward after', () => {
    const r = base({ exceptions: ['2026-01-03'], ends: { type: 'after', count: 5 } });
    expect(dates(r, '2026-01-01', '2026-01-10')).toEqual([
      '2026-01-01',
      '2026-01-02',
      '2026-01-04',
      '2026-01-05',
      '2026-01-06',
    ]);
  });

  it('ends.on stops at the date', () => {
    const r = base({ ends: { type: 'on', date: '2026-01-03' } });
    expect(dates(r, '2026-01-01', '2026-01-10')).toEqual([
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
    ]);
  });
});

describe('expandDates — slots', () => {
  it('carries slots per occurrence', () => {
    const r = base({ slots: [{ start: '09:00', end: '10:00' }] });
    expect(expandDates(r, '2026-01-01', '2026-01-02')).toEqual([
      { date: '2026-01-01', slots: [{ start: '09:00', end: '10:00' }] },
      { date: '2026-01-02', slots: [{ start: '09:00', end: '10:00' }] },
    ]);
  });
});

describe('expandFlexiblePeriods', () => {
  const ends = { type: 'never' } as const;
  it('day periods', () => {
    const r = {
      count: 1,
      period: 'day' as const,
      durationMin: 30,
      windows: [],
      minGapDays: 0,
      startsOn: '2026-12-10',
      ends,
    };
    expect(expandFlexiblePeriods(r, '2026-12-10', '2026-12-12', 1)).toEqual([
      { periodKey: 'D:2026-12-10', from: '2026-12-10', to: '2026-12-10' },
      { periodKey: 'D:2026-12-11', from: '2026-12-11', to: '2026-12-11' },
      { periodKey: 'D:2026-12-12', from: '2026-12-12', to: '2026-12-12' },
    ]);
  });

  it('week periods anchored on weekStart', () => {
    const r = {
      count: 1,
      period: 'week' as const,
      durationMin: 30,
      windows: [],
      minGapDays: 0,
      startsOn: '2026-12-10',
      ends,
    };
    expect(expandFlexiblePeriods(r, '2026-12-14', '2026-12-20', 1)).toEqual([
      { periodKey: 'W:2026-12-14', from: '2026-12-14', to: '2026-12-20' },
    ]);
  });

  it('month periods', () => {
    const r = {
      count: 1,
      period: 'month' as const,
      durationMin: 30,
      windows: [],
      minGapDays: 0,
      startsOn: '2026-12-10',
      ends,
    };
    expect(expandFlexiblePeriods(r, '2026-12-01', '2026-12-31', 1)).toEqual([
      { periodKey: 'M:2026-12', from: '2026-12-01', to: '2026-12-31' },
    ]);
  });
});

describe('security: skip-ahead, caps & never-yielding rules', () => {
  it('daily with a year-1 startsOn skips straight to the from window', () => {
    const rule: RecurrenceRule = base({ startsOn: '0001-01-01' });
    expect(dates(rule, '2026-01-01', '2026-01-05')).toEqual([
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
      '2026-01-04',
      '2026-01-05',
    ]);
  });

  it('ends.after keeps counting occurrences before the requested range', () => {
    const rule = base({ startsOn: '2026-01-01', interval: 2, ends: { type: 'after', count: 10 } });
    // Occurs Jan 1,3,5,7,9,11,13,15,17,19; the last three fall inside the window.
    expect(dates(rule, '2026-01-15', '2026-01-30')).toEqual([
      '2026-01-15',
      '2026-01-17',
      '2026-01-19',
    ]);
  });

  it('ends.after expired before from yields nothing (skip-ahead stays exact)', () => {
    const rule = base({ startsOn: '2026-01-01', interval: 1, ends: { type: 'after', count: 5 } });
    expect(dates(rule, '2026-01-10', '2026-02-01')).toEqual([]);
  });

  it('weekly skips ahead across old startsOn', () => {
    const rule = base({
      freq: 'weekly',
      interval: 1,
      rows: [{ weekdays: [1, 3], slots: [] }],
      startsOn: '0001-01-01',
    });
    expect(dates(rule, '2026-12-14', '2026-12-16')).toEqual(['2026-12-14', '2026-12-16']);
  });

  it('monthly with no monthly pattern yields nothing instead of spinning', () => {
    const rule = base({ freq: 'monthly', interval: 1, startsOn: '2026-01-01' });
    expect(dates(rule, '2026-01-01', '2030-01-01')).toEqual([]);
  });

  it('weekly with no rows yields nothing instead of spinning', () => {
    const rule = base({ freq: 'weekly', interval: 1, rows: [], startsOn: '2026-01-01' });
    expect(dates(rule, '2026-01-01', '2030-01-01')).toEqual([]);
  });

  it('yearly Feb 30 yields nothing instead of spinning', () => {
    const rule = base({ freq: 'yearly', yearly: { month: 2, day: 30 }, startsOn: '2026-02-28' });
    expect(dates(rule, '2026-01-01', '2035-01-01')).toEqual([]);
  });

  it('monthly day 30 with interval 12 from February yields nothing instead of spinning', () => {
    const rule = base({
      freq: 'monthly',
      interval: 12,
      monthly: { mode: 'day', day: 30 },
      startsOn: '2026-02-01',
    });
    expect(dates(rule, '2026-01-01', '2035-01-01')).toEqual([]);
  });

  it('expansion is hard-capped even for never-ending rules', () => {
    const rule = base({ startsOn: '1970-01-01' });
    const out = expandDates(rule, '2026-01-01', '2200-12-31');
    expect(out.length).toBeLessThanOrEqual(11_000);
  });

  it('exceptions stay excluded across the skip-ahead and do not uncap the walk', () => {
    const rule = base({
      startsOn: '2026-01-01',
      interval: 2,
      exceptions: ['2026-01-15', '2026-01-17'],
    });
    expect(dates(rule, '2026-01-15', '2026-01-21')).toEqual(['2026-01-19', '2026-01-21']);
  });
});

describe('nextOccurrences / periodKeyFor / segmentFor', () => {
  it('nextOccurrences returns the next n', () => {
    const r = base({});
    expect(nextOccurrences(r, '2026-01-01', 3).map((o) => o.date)).toEqual([
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
    ]);
  });

  it('periodKeyFor', () => {
    expect(periodKeyFor('2026-12-16', 'day', 1)).toBe('D:2026-12-16');
    expect(periodKeyFor('2026-12-16', 'week', 1)).toBe('W:2026-12-14');
    expect(periodKeyFor('2026-12-16', 'week', 7)).toBe('W:2026-12-13');
    expect(periodKeyFor('2026-12-16', 'month', 1)).toBe('M:2026-12');
  });

  it('segmentFor picks the latest effectiveFrom <= date', () => {
    const seg: ScheduleSegment[] = [
      { effectiveFrom: '2026-01-01', mode: 'fixed', rule: base({}) },
      { effectiveFrom: '2026-06-01', mode: 'fixed', rule: base({}) },
    ];
    expect(segmentFor(seg, '2026-03-01')?.effectiveFrom).toBe('2026-01-01');
    expect(segmentFor(seg, '2026-06-15')?.effectiveFrom).toBe('2026-06-01');
    expect(segmentFor(seg, '2025-12-01')).toBeNull();
  });
});
