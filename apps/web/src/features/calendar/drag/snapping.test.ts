//: drag snapping math (pure helpers).
import { describe, expect, it } from 'vitest';
import {
  clampDayMinutes,
  minutesToTime,
  snapMinute,
  snapRange,
  yToDayMinutes,
} from './snapping.ts';

describe('snapMinute', () => {
  it('snaps to the top of the slot (floor)', () => {
    expect(snapMinute(7, 15)).toBe(0);
    expect(snapMinute(14, 15)).toBe(0);
    expect(snapMinute(15, 15)).toBe(15);
    expect(snapMinute(29, 15)).toBe(15);
    expect(snapMinute(30, 15)).toBe(30);
    expect(snapMinute(37, 5)).toBe(35);
  });

  it('defaults to 15 minutes', () => {
    expect(snapMinute(7)).toBe(0);
    expect(snapMinute(47)).toBe(45);
  });

  it('floors when step <= 0', () => {
    expect(snapMinute(7.9, 0)).toBe(7);
    expect(snapMinute(14.1, -5)).toBe(14);
  });
});

describe('clampDayMinutes', () => {
  it('clamps into [0, 1440)', () => {
    expect(clampDayMinutes(-30)).toBe(0);
    expect(clampDayMinutes(1500)).toBe(1440);
    expect(clampDayMinutes(600)).toBe(600);
  });
});

describe('yToDayMinutes', () => {
  const rect = { top: 100, height: 480 }; // 10 hours at 48px/h

  it('maps the axis origin to the origin minute', () => {
    expect(yToDayMinutes(100, rect, 420, 48)).toBe(420); // 07:00
  });

  it('maps pointer Y to minutes-of-day', () => {
    expect(yToDayMinutes(340, rect, 420, 48)).toBe(720); // 12:00
  });
});

describe('snapRange', () => {
  it('keeps the duration when keepDuration (Alt not held)', () => {
    expect(snapRange(63, 120, 15, true)).toEqual({ start: 60, end: 117 });
    expect(snapRange(22, 90, 15, true)).toEqual({ start: 15, end: 83 });
  });

  it('floors both ends independently with keepDuration=false (Alt = 5min)', () => {
    expect(snapRange(22, 43, 5, false)).toEqual({ start: 20, end: 40 });
  });

  it('never produces an empty range', () => {
    const r = snapRange(58, 59, 15, false);
    expect(r.end - r.start).toBeGreaterThanOrEqual(15);
  });
});

describe('minutesToTime', () => {
  it('formats HH:MM', () => {
    expect(minutesToTime(719)).toBe('11:59');
    expect(minutesToTime(1440)).toBe('00:00');
    expect(minutesToTime(1500)).toBe('01:00');
  });
});
