import { describe, expect, it } from 'vitest';
import { addDays, ceilTo, compare, diffDays, floorTo, formatDate, parseDate, parseTime, startOfLocalDate, toInstant, toLocal, weekdayOf } from './helpers.ts';

describe('addDays / diffDays / weekdayOf / compare', () => {
  it('adds days across month/year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
  });

  it('diffDays returns whole days', () => {
    expect(diffDays('2026-12-16', '2026-12-20')).toBe(4);
    expect(diffDays('2026-12-20', '2026-12-16')).toBe(-4);
    expect(diffDays('2026-01-01', '2027-01-01')).toBe(365);
  });

  it('weekdayOf is ISO (Mon=1..Sun=7)', () => {
    expect(weekdayOf('2026-12-14')).toBe(1); // Monday
    expect(weekdayOf('2026-12-20')).toBe(7); // Sunday
    expect(weekdayOf('2026-12-16')).toBe(3); // Wednesday
  });

  it('compare sorts dates', () => {
    expect(compare('2026-01-01', '2026-02-01')).toBe(-1);
    expect(compare('2026-02-01', '2026-01-01')).toBe(1);
    expect(compare('2026-01-01', '2026-01-01')).toBe(0);
  });
});

describe('parse / format', () => {
  it('parseDate and formatDate normalize', () => {
    expect(parseDate('2026-12-16')).toBe('2026-12-16');
    expect(formatDate('2026-12-16')).toBe('2026-12-16');
  });

  it('parseTime normalizes to HH:MM', () => {
    expect(parseTime('09:30')).toBe('09:30');
    expect(parseTime('14:05')).toBe('14:05');
  });
});

describe('toInstant / toLocal', () => {
  it('round-trips an instant through Berlin', () => {
    const t = toInstant('2026-12-16', '14:00', 'Europe/Berlin');
    expect(toLocal(t, 'Europe/Berlin')).toEqual({ date: '2026-12-16', time: '14:00' });
  });

  it('DST spring-forward gap shifts later (compatible)', () => {
    // 02:30 on 2026-03-29 Berlin does not exist → shifted to 03:30
    const t = toInstant('2026-03-29', '02:30', 'Europe/Berlin');
    expect(toLocal(t, 'Europe/Berlin')).toEqual({ date: '2026-03-29', time: '03:30' });
  });
});

describe('startOfLocalDate / floorTo / ceilTo', () => {
  it('startOfLocalDate is midnight local', () => {
    const t = startOfLocalDate('2026-12-16', 'America/New_York');
    expect(toLocal(t, 'America/New_York')).toEqual({ date: '2026-12-16', time: '00:00' });
  });

  it('floorTo and ceilTo round to minute boundaries', () => {
    const base = toInstant('2026-12-16', '10:07', 'UTC');
    expect(floorTo(base, 5)).toBe(toInstant('2026-12-16', '10:05', 'UTC'));
    expect(ceilTo(base, 5)).toBe(toInstant('2026-12-16', '10:10', 'UTC'));
    const aligned = toInstant('2026-12-16', '10:05', 'UTC');
    expect(floorTo(aligned, 5)).toBe(aligned);
    expect(ceilTo(aligned, 5)).toBe(aligned);
  });
});