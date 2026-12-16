import { describe, expect, it } from 'vitest';
import type { BoundarySettings } from '@prime/contracts';
import { axisOrigin, collapsedAxisEnd, wallMinutesFrom } from './axis.ts';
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