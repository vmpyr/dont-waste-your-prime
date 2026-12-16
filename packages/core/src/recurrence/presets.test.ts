import { describe, expect, it } from 'vitest';
import { compilePreset } from './presets.ts';

describe('compilePreset', () => {
  const ends = { type: 'never' } as const;

  it('daily', () => {
    const r = compilePreset({ preset: 'daily', startsOn: '2026-01-01', ends, slots: [{ start: '09:00', end: '09:30' }] });
    expect(r).toMatchObject({ freq: 'daily', interval: 1, slots: [{ start: '09:00', end: '09:30' }] });
  });

  it('weekdays → weekly rows Mon-Fri', () => {
    const r = compilePreset({ preset: 'weekdays', startsOn: '2026-01-01', ends });
    expect(r.freq).toBe('weekly');
    expect(r.rows).toEqual([{ weekdays: [1, 2, 3, 4, 5], slots: [] }]);
  });

  it('weekly with interval', () => {
    const r = compilePreset({ preset: 'weekly', startsOn: '2026-01-01', ends, weekdays: [2, 4], weeklyInterval: 2 });
    expect(r).toMatchObject({ freq: 'weekly', interval: 2, rows: [{ weekdays: [2, 4], slots: [] }] });
  });

  it('every_n_days', () => {
    const r = compilePreset({ preset: 'every_n_days', startsOn: '2026-01-01', ends, everyDays: 3 });
    expect(r).toMatchObject({ freq: 'daily', interval: 3 });
  });

  it('monthly_day', () => {
    const r = compilePreset({ preset: 'monthly_day', startsOn: '2026-01-01', ends, day: 15 });
    expect(r.monthly).toEqual({ mode: 'day', day: 15 });
  });

  it('monthly_nth', () => {
    const r = compilePreset({ preset: 'monthly_nth', startsOn: '2026-01-01', ends, nth: -1, weekday: 5 });
    expect(r.monthly).toEqual({ mode: 'nth', nth: -1, weekday: 5 });
  });

  it('yearly', () => {
    const r = compilePreset({ preset: 'yearly', startsOn: '2026-01-01', ends, month: 3, yearDay: 29 });
    expect(r.yearly).toEqual({ month: 3, day: 29 });
  });

  it('advanced throws', () => {
    expect(() => compilePreset({ preset: 'advanced', startsOn: '2026-01-01', ends })).toThrow();
  });
});