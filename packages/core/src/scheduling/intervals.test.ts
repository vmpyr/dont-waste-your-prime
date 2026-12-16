import { describe, expect, it } from 'vitest';
import {
  clipInterval,
  expandInterval,
  intervalLength,
  maxSpan,
  mergeIntervals,
  overlapFraction,
  overlapLen,
  overlaps,
  subtractIntervals,
} from './intervals.ts';

describe('intervals utils', () => {
  it('computes overlap length and overlap test', () => {
    expect(overlapLen({ from: 0, to: 100 }, { from: 50, to: 150 })).toBe(50);
    expect(overlapLen({ from: 0, to: 10 }, { from: 20, to: 30 })).toBe(0);
    expect(overlaps({ from: 0, to: 100 }, { from: 100, to: 200 })).toBe(false);
    expect(overlaps({ from: 0, to: 100 }, { from: 99, to: 200 })).toBe(true);
  });

  it('computes overlap fraction of a covered by b', () => {
    expect(overlapFraction({ from: 0, to: 100 }, { from: 25, to: 75 })).toBeCloseTo(0.5);
    expect(overlapFraction({ from: 0, to: 100 }, { from: 50, to: 100 })).toBeCloseTo(0.5);
    expect(overlapFraction({ from: 0, to: 0 }, { from: 0, to: 10 })).toBe(0);
  });

  it('expands by a buffer on both sides', () => {
    expect(expandInterval({ from: 100, to: 200 }, 10)).toEqual({ from: 100 - 600000, to: 200 + 600000 });
  });

  it('merges overlapping and touching intervals', () => {
    expect(mergeIntervals([{ from: 0, to: 10 }, { from: 5, to: 15 }, { from: 20, to: 30 }])).toEqual([
      { from: 0, to: 15 },
      { from: 20, to: 30 },
    ]);
  });

  it('subtracts intervals', () => {
    expect(subtractIntervals([{ from: 0, to: 100 }], [{ from: 25, to: 75 }])).toEqual([
      { from: 0, to: 25 },
      { from: 75, to: 100 },
    ]);
  });

  it('computes interval length and max span', () => {
    expect(intervalLength({ from: 0, to: 100 })).toBe(100);
    expect(maxSpan([{ from: 0, to: 10 }, { from: 20, to: 100 }])).toBe(80);
  });

  it('clips intervals to a range', () => {
    expect(clipInterval({ from: -10, to: 50 }, 0, 100)).toEqual({ from: 0, to: 50 });
    expect(clipInterval({ from: 0, to: 5 }, 10, 100)).toBeNull();
  });
});