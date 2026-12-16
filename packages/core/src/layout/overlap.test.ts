import { describe, expect, it } from 'vitest';
import type { OverlapItem } from './overlap.ts';
import { conflictRanges, packColumn } from './overlap.ts';

const item = (id: string, from: number, to: number, extra: Partial<OverlapItem> = {}): OverlapItem => ({
  id, from, to, ...extra,
});

describe('packColumn', () => {
  it('places non-overlapping items in lane 0', () => {
    const { items } = packColumn([item('a', 0, 10), item('b', 20, 30)]);
    expect(items.find((i) => i.id === 'a')).toMatchObject({ lane: 0, lanes: 1, hidden: false });
    expect(items.find((i) => i.id === 'b')).toMatchObject({ lane: 0, lanes: 1, hidden: false });
  });

  it('packs overlapping items into separate lanes', () => {
    const { items, hiddenCount } = packColumn([item('a', 0, 100), item('b', 10, 110), item('c', 20, 120)]);
    expect(hiddenCount).toBe(0);
    const lanes = Object.fromEntries(items.map((i) => [i.id, i.lane]));
    expect(new Set(Object.values(lanes)).size).toBe(3);
  });

  it('hides items beyond maxVisible and reports hiddenCount', () => {
    const its = [item('a', 0, 100), item('b', 10, 110), item('c', 20, 120), item('d', 30, 130), item('e', 40, 140)];
    const { items, hiddenCount } = packColumn(its);
    expect(hiddenCount).toBe(2);
    expect(items.filter((i) => i.hidden).map((i) => i.id)).toEqual(['d', 'e']);
    // visible items share a 3-lane column
    for (const i of items.filter((i) => !i.hidden)) expect(i.lanes).toBe(3);
    // hidden items carry the +N count for the stack chip
    expect(items.find((i) => i.id === 'd')).toMatchObject({ hidden: true, hiddenCount: 2 });
  });

  it('separate clusters do not share hidden counts', () => {
    const its = [
      item('a', 0, 100), item('b', 10, 110), item('c', 20, 120),
      item('x', 500, 600), item('y', 510, 610), item('z', 520, 620),
    ];
    const { hiddenCount } = packColumn(its);
    expect(hiddenCount).toBe(0); // 3 per cluster is within maxVisible
  });
});

describe('conflictRanges', () => {
  it('returns overlap of two busy non-free non-done items', () => {
    const ranges = conflictRanges([
      item('a', 0, 100, { busy: true }),
      item('b', 50, 150, { busy: true }),
      item('c', 200, 300, { busy: true }),
    ]);
    expect(ranges).toEqual([{ from: 50, to: 100 }]);
  });

  it('merges overlapping conflict ranges', () => {
    const ranges = conflictRanges([
      item('a', 0, 100, { busy: true }),
      item('b', 50, 150, { busy: true }),
      item('c', 80, 200, { busy: true }),
    ]);
    expect(ranges).toEqual([{ from: 50, to: 150 }]);
  });

  it('ignores free and done items', () => {
    const ranges = conflictRanges([
      item('a', 0, 100, { busy: true }),
      item('b', 50, 150, { free: true }),
      item('c', 60, 120, { busy: true, done: true }),
      item('d', 70, 130, { busy: false }),
    ]);
    expect(ranges).toEqual([]);
  });
});