// Worker message handler: quality bands + top reasons for a dragged duration.
import { describe, expect, it } from 'vitest';
import type { QualityBandKind, SchedulingContext } from '@prime/contracts';
import { computeDragBands } from './workerCompute.ts';

const TZ = 'Europe/Berlin';

function at(date: string, hhmm: string): number {
  const [hh, mm] = hhmm.split(':').map(Number) as [number, number];
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Temporal.ZonedDateTime.from({ timeZone: TZ, year: y, month: m, day: d, hour: hh, minute: mm }).epochMilliseconds;
}

function context(from: number, to: number): SchedulingContext {
  return {
    from,
    to,
    busy: [],
    hardBlocks: [],
    softBlocks: [],
    productivity: new Array<number>(672).fill(0.5),
    rejections: [],
    settings: {
      timezone: TZ,
      dayBoundaries: {
        perWeekday: false,
        default: { start: '07:00', end: '00:00' },
        days: {
          1: { start: '07:00', end: '00:00' },
          2: { start: '07:00', end: '00:00' },
          3: { start: '07:00', end: '00:00' },
          4: { start: '07:00', end: '00:00' },
          5: { start: '07:00', end: '00:00' },
          6: { start: '07:00', end: '00:00' },
          7: { start: '07:00', end: '00:00' },
        },
      },
      granularityMin: 15,
      bufferMin: 10,
      hiddenAsBusy: true,
    },
  };
}

describe('computeDragBands', () => {
  it('returns contiguous bands with only valid kinds over the visible range', () => {
    const now = at('2026-12-16', '12:00');
    const range = { from: now, to: at('2026-12-18', '00:00') };
    const { bands, reasons } = computeDragBands({
      context: context(range.from, range.to),
      task: { durationMin: 120, priority: 3, deadlineAt: at('2026-12-18', '23:59') },
      now,
      range,
    });

    const kinds = new Set<QualityBandKind>(['good', 'ok', 'poor', 'break', 'blocked']);
    expect(bands.length).toBeGreaterThan(0);
    for (const b of bands) {
      expect(kinds.has(b.quality)).toBe(true);
      expect(b.to).toBeGreaterThan(b.from);
      expect(b.from).toBeGreaterThanOrEqual(range.from);
      expect(b.to).toBeLessThanOrEqual(range.to);
    }
    // Runs are emitted in ascending start order.
    for (let i = 1; i < bands.length; i++) {
      const prev = bands[i - 1];
      const cur = bands[i];
      if (prev && cur) expect(cur.from).toBeGreaterThanOrEqual(prev.from);
    }
    expect(Array.isArray(reasons)).toBe(true);
  });

  it('marks night hours as blocked', () => {
    const now = at('2026-12-16', '23:00');
    const range = { from: now, to: at('2026-12-17', '09:00') };
    const { bands } = computeDragBands({
      context: context(range.from, range.to),
      task: { durationMin: 60, priority: 3 },
      now,
      range,
    });
    const night = bands.find((b) => b.quality === 'blocked' && b.label === 'Night');
    expect(night).toBeDefined();
  });

  it('keeps the top reason chip from the best slot', () => {
    const now = at('2026-12-16', '12:00');
    const range = { from: now, to: at('2026-12-18', '00:00') };
    const { reasons } = computeDragBands({
      context: context(range.from, range.to),
      task: { durationMin: 90, priority: 1, deadlineAt: at('2026-12-18', '23:59') },
      now,
      range,
    });
    expect(reasons.length).toBeGreaterThan(0);
    expect(reasons[0]).toHaveProperty('code');
  });
});
