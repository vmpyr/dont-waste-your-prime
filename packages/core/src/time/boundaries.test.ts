import { describe, expect, it } from 'vitest';
import type { BoundarySettings, Weekday } from '@prime/contracts';
import {
  boundaryFor,
  dayEndInstant,
  dayStartInstant,
  dayZoneIntervals,
  isNight,
  logicalDayOf,
  nightIntervals,
  resolveTimeInUserDay,
  userDayOf,
  weekOf,
} from './boundaries.ts';
import { toInstant } from './helpers.ts';

const dayBoundary = (start: string, end: string): BoundarySettings => {
  const b = { start, end };
  return {
    perWeekday: false,
    default: b,
    days: { 1: b, 2: b, 3: b, 4: b, 5: b, 6: b, 7: b },
  };
};

const d0800 = dayBoundary('08:00', '00:00');

describe('dayStartInstant / dayEndInstant', () => {
  it('default 08:00->00:00: end is next midnight', () => {
    const s = d0800;
    expect(dayStartInstant('2026-12-16', s, 'Europe/Berlin')).toBe(toInstant('2026-12-16', '08:00', 'Europe/Berlin'));
    expect(dayEndInstant('2026-12-16', s, 'Europe/Berlin')).toBe(toInstant('2026-12-17', '00:00', 'Europe/Berlin'));
  });

  it('dayStart is monotonic across DST spring-forward (Berlin)', () => {
    const s = d0800;
    // 2026-03-29 is spring forward; day start 08:00 CEST
    expect(dayStartInstant('2026-03-28', s, 'Europe/Berlin')).toBe(1774681200000);
    expect(dayStartInstant('2026-03-29', s, 'Europe/Berlin')).toBe(1774764000000);
    expect(dayStartInstant('2026-03-30', s, 'Europe/Berlin')).toBe(1774850400000);
    expect(dayStartInstant('2026-03-29', s, 'Europe/Berlin')).toBeGreaterThan(
      dayStartInstant('2026-03-28', s, 'Europe/Berlin'),
    );
  });

  it('dayStart monotonic across DST fall-back (New York)', () => {
    const s = d0800;
    expect(dayStartInstant('2026-10-31', s, 'America/New_York')).toBe(1793448000000);
    expect(dayStartInstant('2026-11-01', s, 'America/New_York')).toBe(1793538000000);
    expect(dayStartInstant('2026-11-01', s, 'America/New_York')).toBeGreaterThan(
      dayStartInstant('2026-10-31', s, 'America/New_York'),
    );
  });

  it('end<=start always crosses to next day', () => {
    const s = dayBoundary('07:00', '01:00');
    expect(dayStartInstant('2026-01-14', s, 'Europe/Berlin')).toBe(toInstant('2026-01-14', '07:00', 'Europe/Berlin'));
    expect(dayEndInstant('2026-01-14', s, 'Europe/Berlin')).toBe(toInstant('2026-01-15', '01:00', 'Europe/Berlin'));
  });

  it('end>start stays on same day', () => {
    const s = dayBoundary('08:00', '22:00');
    expect(dayEndInstant('2026-12-16', s, 'Europe/Berlin')).toBe(toInstant('2026-12-16', '22:00', 'Europe/Berlin'));
  });
});

describe('boundaryFor (per-weekday)', () => {
  it('selects per-weekday boundary when enabled', () => {
    const b = { start: '08:00', end: '00:00' };
    const weekend = { start: '09:00', end: '00:00' };
    const s: BoundarySettings = {
      perWeekday: true,
      default: b,
      days: { 1: b, 2: b, 3: b, 4: b, 5: b, 6: weekend, 7: weekend },
    };
    expect(boundaryFor('2026-12-16', s)).toEqual(b); // Wed
    expect(boundaryFor('2026-12-19', s)).toEqual(weekend); // Sat
  });
});

describe('logicalDayOf / isNight', () => {
  it('returns the calendar date before the day-start boundary', () => {
    const s = d0800;
    // 03:00 Berlin is before 08:00 day start, but still the same calendar date
    const t = toInstant('2026-12-16', '03:00', 'Europe/Berlin');
    expect(logicalDayOf(t, s, 'Europe/Berlin')).toBe('2026-12-16');
  });

  it('maps within-day to the same logical day', () => {
    const s = d0800;
    const t = toInstant('2026-12-16', '12:00', 'Europe/Berlin');
    expect(logicalDayOf(t, s, 'Europe/Berlin')).toBe('2026-12-16');
  });

  it('after-midnight end keeps night on the correct logical day', () => {
    const s = dayBoundary('07:00', '01:00');
    // 00:30 on 2026-01-15 is inside the day zone of logical day 2026-01-14 (day extends to 01:00)
    const t = toInstant('2026-01-15', '00:30', 'Europe/Berlin');
    expect(isNight(t, s, 'Europe/Berlin')).toBe(false);
    expect(logicalDayOf(t, s, 'Europe/Berlin')).toBe('2026-01-15');
    // 02:00 and 06:00 are night (01:00..07:00)
    expect(isNight(toInstant('2026-01-15', '02:00', 'Europe/Berlin'), s, 'Europe/Berlin')).toBe(true);
    expect(isNight(toInstant('2026-01-15', '06:00', 'Europe/Berlin'), s, 'Europe/Berlin')).toBe(true);
    expect(logicalDayOf(toInstant('2026-01-15', '02:00', 'Europe/Berlin'), s, 'Europe/Berlin')).toBe('2026-01-15');
    // 08:00 is day
    expect(isNight(toInstant('2026-01-15', '08:00', 'Europe/Berlin'), s, 'Europe/Berlin')).toBe(false);
  });

  it('isNight across DST transition in New York', () => {
    const s = d0800;
    // night of 2026-11-01 (fall back): dayEnd 2026-11-01 -> next midnight 01:00 EST
    // 00:30 EST on 2026-11-01 is night
    const t = toInstant('2026-11-01', '00:30', 'America/New_York');
    expect(isNight(t, s, 'America/New_York')).toBe(true);
    expect(logicalDayOf(t, s, 'America/New_York')).toBe('2026-11-01');
  });
});

describe('userDayOf / resolveTimeInUserDay', () => {
  const tz = 'Europe/Berlin';

  it('overnight boundaries map after-midnight instants to the previous user day', () => {
    const s = dayBoundary('08:00', '01:00');
    const day = '2026-12-16';
    expect(userDayOf(toInstant(day, '22:00', tz), s, tz)).toBe(day);
    expect(userDayOf(toInstant('2026-12-17', '00:30', tz), s, tz)).toBe(day);
    expect(userDayOf(toInstant('2026-12-17', '02:00', tz), s, tz)).toBe(day);
    expect(userDayOf(toInstant('2026-12-17', '08:00', tz), s, tz)).toBe('2026-12-17');
  });

  it('overnight resolveTimeInUserDay places times before start on the next date', () => {
    const s = dayBoundary('08:00', '01:00');
    const day = '2026-12-16';
    expect(resolveTimeInUserDay(day, '22:00', s, tz)).toBe(toInstant(day, '22:00', tz));
    expect(resolveTimeInUserDay(day, '00:30', s, tz)).toBe(toInstant('2026-12-17', '00:30', tz));
    expect(resolveTimeInUserDay(day, '00:00', s, tz)).toBe(toInstant('2026-12-17', '00:00', tz));
    expect(resolveTimeInUserDay(day, '08:00', s, tz)).toBe(toInstant(day, '08:00', tz));
  });

  it('standard same-day boundaries stay on the calendar date', () => {
    const s = dayBoundary('07:00', '23:00');
    const day = '2026-12-16';
    expect(userDayOf(toInstant(day, '00:30', tz), s, tz)).toBe(day);
    expect(userDayOf(toInstant(day, '12:00', tz), s, tz)).toBe(day);
    expect(userDayOf(toInstant(day, '23:30', tz), s, tz)).toBe(day);
    expect(resolveTimeInUserDay(day, '00:30', s, tz)).toBe(toInstant(day, '00:30', tz));
    expect(resolveTimeInUserDay(day, '12:00', s, tz)).toBe(toInstant(day, '12:00', tz));
    expect(resolveTimeInUserDay(day, '23:00', s, tz)).toBe(toInstant(day, '23:00', tz));
  });

  it('per-weekday boundaries mix overnight Friday with standard Saturday', () => {
    const friday = { start: '08:00', end: '02:00' };
    const saturday = { start: '09:00', end: '23:00' };
    const s: BoundarySettings = {
      perWeekday: true,
      default: friday,
      days: { 1: friday, 2: friday, 3: friday, 4: friday, 5: friday, 6: saturday, 7: friday },
    };
    // 2026-12-18 is Friday, 2026-12-19 Saturday, 2026-12-20 Sunday.
    expect(userDayOf(toInstant('2026-12-19', '00:30', tz), s, tz)).toBe('2026-12-18');
    expect(userDayOf(toInstant('2026-12-19', '09:00', tz), s, tz)).toBe('2026-12-19');
    expect(userDayOf(toInstant('2026-12-20', '00:30', tz), s, tz)).toBe('2026-12-20');
    expect(resolveTimeInUserDay('2026-12-18', '00:30', s, tz)).toBe(toInstant('2026-12-19', '00:30', tz));
    expect(resolveTimeInUserDay('2026-12-18', '22:00', s, tz)).toBe(toInstant('2026-12-18', '22:00', tz));
    expect(resolveTimeInUserDay('2026-12-19', '00:30', s, tz)).toBe(toInstant('2026-12-19', '00:30', tz));
  });

  it('handles DST spring-forward and fall-back dates', () => {
    const s = dayBoundary('08:00', '01:00');
    // Europe/Berlin springs forward on 2026-03-29.
    expect(userDayOf(toInstant('2026-03-29', '00:30', tz), s, tz)).toBe('2026-03-28');
    expect(userDayOf(toInstant('2026-03-29', '08:00', tz), s, tz)).toBe('2026-03-29');
    expect(resolveTimeInUserDay('2026-03-28', '00:30', s, tz)).toBe(toInstant('2026-03-29', '00:30', tz));
    expect(resolveTimeInUserDay('2026-03-29', '00:30', s, tz)).toBe(toInstant('2026-03-30', '00:30', tz));

    // America/New_York falls back on 2026-11-01.
    const ny = 'America/New_York';
    expect(userDayOf(toInstant('2026-11-01', '00:30', ny), s, ny)).toBe('2026-10-31');
    expect(userDayOf(toInstant('2026-11-01', '08:00', ny), s, ny)).toBe('2026-11-01');
    expect(resolveTimeInUserDay('2026-10-31', '00:30', s, ny)).toBe(toInstant('2026-11-01', '00:30', ny));
  });
});

describe('weekOf', () => {
  const s = d0800;
  it('Monday weekStart: returns Mon..Mon', () => {
    const w = weekOf(toInstant('2026-12-17', '12:00', 'Europe/Berlin'), s, 'Europe/Berlin', 1);
    expect(w.weekStartDate).toBe('2026-12-14');
    expect(w.from).toBe(toInstant('2026-12-14', '00:00', 'Europe/Berlin'));
    expect(w.to).toBe(toInstant('2026-12-21', '00:00', 'Europe/Berlin'));
  });

  it('Sunday weekStart: returns Sun..Sun', () => {
    const w = weekOf(toInstant('2026-12-17', '12:00', 'Europe/Berlin'), s, 'Europe/Berlin', 7);
    expect(w.weekStartDate).toBe('2026-12-13');
  });

  it('handles a day at week boundary', () => {
    // Monday 2026-12-14 with weekStart Mon → same day
    const w = weekOf(toInstant('2026-12-14', '12:00', 'Europe/Berlin'), s, 'Europe/Berlin', 1 as Weekday);
    expect(w.weekStartDate).toBe('2026-12-14');
  });
});

describe('nightIntervals / dayZoneIntervals', () => {
  const s = d0800;
  it('night intervals cover the bottom of each column', () => {
    const from = toInstant('2026-12-16', '00:00', 'Europe/Berlin');
    const to = toInstant('2026-12-17', '08:00', 'Europe/Berlin');
    const nights = nightIntervals(from, to, s, 'Europe/Berlin');
    expect(nights).toEqual([
      { from: toInstant('2026-12-16', '00:00', 'Europe/Berlin'), to: toInstant('2026-12-16', '08:00', 'Europe/Berlin') },
      { from: toInstant('2026-12-17', '00:00', 'Europe/Berlin'), to: toInstant('2026-12-17', '08:00', 'Europe/Berlin') },
    ]);
  });

  it('dayZoneIntervals complement the night', () => {
    const from = toInstant('2026-12-16', '08:00', 'Europe/Berlin');
    const to = toInstant('2026-12-17', '08:00', 'Europe/Berlin');
    const zones = dayZoneIntervals(from, to, s, 'Europe/Berlin');
    expect(zones).toEqual([
      { from: toInstant('2026-12-16', '08:00', 'Europe/Berlin'), to: toInstant('2026-12-17', '00:00', 'Europe/Berlin') },
    ]);
  });

  it('clips partial ranges', () => {
    const from = toInstant('2026-12-16', '10:00', 'Europe/Berlin');
    const to = toInstant('2026-12-16', '13:00', 'Europe/Berlin');
    expect(dayZoneIntervals(from, to, s, 'Europe/Berlin')).toEqual([{ from, to }]);
    expect(nightIntervals(from, to, s, 'Europe/Berlin')).toEqual([]);
  });
});