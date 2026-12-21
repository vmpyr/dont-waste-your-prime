//: create-selection snapping helpers (top-only floor during drag + on complete).
import { describe, expect, it } from 'vitest';
import { selectionRange, snapSelectionSlot } from './useCreateSelection.ts';

const DAY = '2026-01-01';

describe('snapSelectionSlot', () => {
  it('snaps pointer minutes to the top of the slot (floor)', () => {
    expect(snapSelectionSlot(7, 15)).toBe(0);
    expect(snapSelectionSlot(14, 15)).toBe(0);
    expect(snapSelectionSlot(15, 15)).toBe(15);
    expect(snapSelectionSlot(29, 15)).toBe(15);
    expect(snapSelectionSlot(30, 15)).toBe(30);
  });

  it('respects the user granularity', () => {
    expect(snapSelectionSlot(29, 10)).toBe(20);
    expect(snapSelectionSlot(59, 30)).toBe(30);
  });

  it('clamps to the day bounds', () => {
    expect(snapSelectionSlot(-20, 15)).toBe(0);
    expect(snapSelectionSlot(1500, 15)).toBe(1440);
  });
});

describe('selectionRange', () => {
  it('snaps anchor and current slot, preserving direction', () => {
    // 15:13 -> 15:00, 17:04 -> 17:00
    const anchor = snapSelectionSlot(15 * 60 + 13, 15);
    const cur = snapSelectionSlot(17 * 60 + 4, 15);
    expect(selectionRange(DAY, anchor, cur, 15)).toEqual({
      date: DAY,
      fromMin: 15 * 60,
      toMin: 17 * 60,
    });
  });

  it('handles upward drags', () => {
    expect(selectionRange(DAY, 10 * 60, 7 * 60 + 45, 15)).toEqual({
      date: DAY,
      fromMin: 7 * 60 + 45,
      toMin: 10 * 60,
    });
  });

  it('keeps a minimum span of one slot while dragging within one slot', () => {
    expect(selectionRange(DAY, 15 * 60, 15 * 60, 15)).toEqual({
      date: DAY,
      fromMin: 15 * 60,
      toMin: 15 * 60 + 15,
    });
  });

  it('clamps both endpoints within [0, 1440]', () => {
    expect(selectionRange(DAY, 1500, -30, 15)).toEqual({
      date: DAY,
      fromMin: 0,
      toMin: 1440,
    });
  });
});
