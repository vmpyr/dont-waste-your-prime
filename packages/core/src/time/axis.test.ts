import { describe, expect, it } from 'vitest';
import type { BoundarySettings } from '@prime/contracts';
import {
  axisMinToY,
  axisOrigin,
  axisYToMin,
  buildCalendarAxis,
  collapsedAxisEnd,
  collapsibleSleepSpans,
  commonNightMinuteSpans,
  dayNightMinuteSpans,
  projectIntervalToAxis,
  wallMinutesFrom,
} from './axis.ts';
import { toInstant } from './helpers.ts';

const dayBoundary = (start: string, end: string): BoundarySettings => {
  const b = { start, end };
  return { perWeekday: false, default: b, days: { 1: b, 2: b, 3: b, 4: b, 5: b, 6: b, 7: b } };
};

describe('axisOrigin', () => {
  it('returns the minimum day-start clock time', () => {
    const s = dayBoundary('08:00', '00:00');
    expect(axisOrigin(['2026-12-16', '2026-12-17'], s)).toBe('08:00');
    const mixed = {
      perWeekday: true,
      default: { start: '08:00', end: '00:00' },
      days: { 1: { start: '08:00', end: '00:00' }, 2: { start: '08:00', end: '00:00' }, 3: { start: '08:00', end: '00:00' }, 4: { start: '08:00', end: '00:00' }, 5: { start: '08:00', end: '00:00' }, 6: { start: '07:00', end: '00:00' }, 7: { start: '07:00', end: '00:00' } },
    } satisfies BoundarySettings;
    expect(axisOrigin(['2026-12-16', '2026-12-19'], mixed)).toBe('07:00'); // Sat has 07:00
  });
});

describe('wallMinutesFrom', () => {
  it('computes wall-clock field difference', () => {
    const t = toInstant('2026-12-16', '14:00', 'Europe/Berlin');
    expect(wallMinutesFrom('2026-12-16', '07:00', t, 'Europe/Berlin')).toBe(7 * 60);
  });

  it('spans into the next day (night expansion)', () => {
    const t = toInstant('2026-12-17', '02:00', 'Europe/Berlin');
    // from 2026-12-16 07:00 to 2026-12-17 02:00 = 19h wall clock
    expect(wallMinutesFrom('2026-12-16', '07:00', t, 'Europe/Berlin')).toBe(19 * 60);
  });

  it('reflects DST: wall clock differs from elapsed ms', () => {
    // Berlin spring forward 2026-03-29: 01:30 CET to 03:30 CEST elapsed is 2h real
    // but wall clock 01:30 -> 03:30 is also 2h. Use a stable non-transition day for the gap-free check:
    const t = toInstant('2026-03-29', '12:00', 'Europe/Berlin');
    // wall from 00:00 that day: 12h
    expect(wallMinutesFrom('2026-03-29', '00:00', t, 'Europe/Berlin')).toBe(12 * 60);
    // elapsed ms from 00:00 CET to 12:00 CEST is only 11h of real time, proving wall-clock usage
    const midnight = toInstant('2026-03-29', '00:00', 'Europe/Berlin');
    expect((t - midnight) / 60000).toBe(11 * 60);
  });
});

describe('collapsedAxisEnd', () => {
  it('axis length is the max dayEnd-to-origin over visible days', () => {
    const s = dayBoundary('08:00', '00:00');
    // dayEnd = next midnight; from 08:00 origin → 16h
    expect(collapsedAxisEnd(['2026-12-16'], s, 'Europe/Berlin')).toBe(16 * 60);
  });
});

describe('dayNightMinuteSpans / commonNightMinuteSpans', () => {
  it('returns wall-clock night spans for one date', () => {
    const s = dayBoundary('08:00', '00:00');
    expect(dayNightMinuteSpans('2026-12-16', s, 'Europe/Berlin')).toEqual([
      { startMin: 0, endMin: 8 * 60 },
    ]);
  });

  it('handles night ending after midnight', () => {
    const s = dayBoundary('07:00', '01:00');
    expect(dayNightMinuteSpans('2026-01-14', s, 'Europe/Berlin')).toEqual([
      { startMin: 60, endMin: 7 * 60 },
    ]);
  });

  it('intersects spans across dates', () => {
    const s = dayBoundary('08:00', '00:00');
    const dates = ['2026-12-16', '2026-12-17'];
    expect(commonNightMinuteSpans(dates, s, 'Europe/Berlin')).toEqual([
      { startMin: 0, endMin: 8 * 60 },
    ]);
    expect(commonNightMinuteSpans([], s, 'Europe/Berlin')).toEqual([]);
  });

  it('uses the narrowest night across dates with per-weekday boundaries', () => {
    const weekday = { start: '08:00', end: '00:00' };
    const weekend = { start: '07:00', end: '00:00' };
    const s: BoundarySettings = {
      perWeekday: true,
      default: weekday,
      days: { 1: weekday, 2: weekday, 3: weekday, 4: weekday, 5: weekday, 6: weekend, 7: weekend },
    };
    expect(commonNightMinuteSpans(['2026-12-16', '2026-12-19'], s, 'Europe/Berlin')).toEqual([
      { startMin: 0, endMin: 7 * 60 },
    ]);
  });
});

describe('collapsibleSleepSpans', () => {
  it('snaps inward to whole hours and drops short spans', () => {
    const s = dayBoundary('07:30', '00:00');
    expect(collapsibleSleepSpans(['2026-12-16'], s, 'Europe/Berlin')).toEqual([
      { startMin: 0, endMin: 7 * 60 },
    ]);
    const narrow = dayBoundary('00:30', '00:00');
    expect(collapsibleSleepSpans(['2026-12-16'], narrow, 'Europe/Berlin')).toEqual([]);
  });
});

describe('buildCalendarAxis', () => {
  const s = dayBoundary('08:00', '00:00');

  it('expanded builds a single full-day segment', () => {
    const axis = buildCalendarAxis(['2026-12-16'], s, 'Europe/Berlin', {
      expanded: true,
      hourPx: 40,
      stripPx: 28,
    });
    expect(axis.collapsed).toBe(false);
    expect(axis.totalHeightPx).toBe(24 * 40);
    expect(axis.segments).toEqual([
      { kind: 'hours', startMin: 0, endMin: 1440, topPx: 0, heightPx: 24 * 40 },
    ]);
  });

  it('collapses common night spans', () => {
    const axis = buildCalendarAxis(['2026-12-16'], s, 'Europe/Berlin', {
      expanded: false,
      hourPx: 40,
      stripPx: 28,
    });
    expect(axis.collapsed).toBe(true);
    expect(axis.segments).toEqual([
      { kind: 'sleep', startMin: 0, endMin: 480, topPx: 0, heightPx: 28 },
      { kind: 'hours', startMin: 480, endMin: 1440, topPx: 28, heightPx: 640 },
    ]);
    expect(axis.totalHeightPx).toBe(668);
  });

  it('stays uncollapsed when there is no collapsible sleep span', () => {
    const axis = buildCalendarAxis([], s, 'Europe/Berlin', { expanded: false, hourPx: 40 });
    expect(axis.collapsed).toBe(false);
    expect(axis.segments).toHaveLength(1);
  });

  it('maps minutes to y and back', () => {
    const axis = buildCalendarAxis(['2026-12-16'], s, 'Europe/Berlin', {
      expanded: false,
      hourPx: 40,
      stripPx: 28,
    });
    expect(axisMinToY(axis, 0)).toBe(0);
    expect(axisMinToY(axis, 480)).toBe(28);
    expect(axisMinToY(axis, 780)).toBe(228);
    expect(axisMinToY(axis, 1440)).toBe(668);
    expect(axisMinToY(axis, 2000)).toBe(668);
    expect(axisYToMin(axis, 0)).toBe(0);
    expect(axisYToMin(axis, 10)).toBe(0);
    expect(axisYToMin(axis, 20)).toBe(480);
    expect(axisYToMin(axis, 28)).toBe(480);
    expect(axisYToMin(axis, 128)).toBe(630);
    expect(axisYToMin(axis, 668)).toBe(1440);
  });

  it('projects intervals onto hour segments only', () => {
    const axis = buildCalendarAxis(['2026-12-16'], s, 'Europe/Berlin', {
      expanded: false,
      hourPx: 40,
      stripPx: 28,
    });
    expect(projectIntervalToAxis(axis, 300, 600)).toEqual([
      { startMin: 480, endMin: 600, topPx: 28, heightPx: 80 },
    ]);
    expect(projectIntervalToAxis(axis, 60, 300)).toEqual([]);
  });
});