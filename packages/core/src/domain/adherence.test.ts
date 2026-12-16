import { describe, expect, it } from 'vitest';
import type { AdherenceOccurrence } from './adherence.ts';
import { adherence, bestStreak, currentStreak } from './adherence.ts';

const done = (): AdherenceOccurrence => ({ status: 'done' });
const notDone = (): AdherenceOccurrence => ({ status: 'scheduled' });
const skippedNotNeeded = (): AdherenceOccurrence => ({ status: 'skipped', skipReason: 'not_needed' });
const skippedOther = (): AdherenceOccurrence => ({ status: 'skipped', skipReason: 'no_time' });

describe('adherence', () => {
  it('done / counted excluding not_needed skips', () => {
    expect(adherence([done(), done(), notDone(), skippedNotNeeded()])).toBeCloseTo(2 / 3);
  });

  it('null when nothing counted', () => {
    expect(adherence([skippedNotNeeded()])).toBeNull();
    expect(adherence([])).toBeNull();
  });
});

describe('streaks', () => {
  it('current streak counts trailing done run from the latest counted occurrence', () => {
    expect(currentStreak([done(), done(), done()])).toBe(3);
    expect(currentStreak([notDone(), done(), done()])).toBe(2);
    expect(currentStreak([done(), notDone(), done()])).toBe(1); // break before trailing
    expect(currentStreak([done(), done(), notDone()])).toBe(0); // latest counted is not done
  });

  it('not_needed skips are ignored in streaks', () => {
    expect(currentStreak([notDone(), skippedNotNeeded(), done(), done()])).toBe(2);
    // a run entirely of not_needed is ignored
    expect(currentStreak([skippedNotNeeded(), skippedNotNeeded()])).toBe(0);
  });

  it('best streak is the max run', () => {
    expect(bestStreak([done(), done(), notDone(), done(), done(), done()])).toBe(3);
    expect(bestStreak([done(), skippedNotNeeded(), done()])).toBe(2);
    expect(bestStreak([])).toBe(0);
  });

  it('a skipped-other occurrence breaks the run', () => {
    expect(currentStreak([done(), skippedOther(), done(), done()])).toBe(2);
    expect(bestStreak([done(), skippedOther(), done(), done()])).toBe(2);
  });
});