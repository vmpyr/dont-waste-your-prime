import { describe, expect, it } from 'vitest';
import type { Interval } from '@prime/contracts';
import { toInstant } from '../time/helpers.ts';
import { dayStartInstant } from '../time/boundaries.ts';
import { qualityBands, type BandsInput } from './bands.ts';
import { makeSettings, morningProductivity } from './test-utils.ts';

const ber = 'Europe/Berlin';
const settings = makeSettings();
const now = toInstant('2026-12-16', '15:12', ber);

function bandsInput(over: Partial<BandsInput> = {}): BandsInput {
  const input: BandsInput = {
    now,
    tz: ber,
    settings,
    task: { durationMin: 30, priority: 1 },
    busy: [],
    hardBlocks: [],
    softBlocks: [],
    productivity: morningProductivity(),
    targetDeficit: null,
  };
  return { ...input, ...over };
}

describe('qualityBands', () => {
  it('merges contiguous equal bands into one', () => {
    const visibleRange: Interval = {
      from: dayStartInstant('2026-12-17', settings.dayBoundaries, ber),
      to: dayStartInstant('2026-12-18', settings.dayBoundaries, ber),
    };
    const bands = qualityBands(bandsInput(), visibleRange);
    expect(bands.length).toBeGreaterThan(0);
    // bands are sorted by start and each is a valid forward span
    for (let i = 0; i < bands.length; i++) {
      const b = bands[i] as (typeof bands)[number];
      expect(b.to).toBeGreaterThan(b.from);
      if (i > 0) {
        const prev = bands[i - 1] as (typeof bands)[number];
        expect(b.from).toBeGreaterThanOrEqual(prev.from);
      }
    }
    // equal-quality grid starts were merged (few bands, not one per 15-min start)
    expect(bands.length).toBeLessThan(60);
  });

  it('produces a break band with the soft block label', () => {
    const visibleRange: Interval = {
      from: dayStartInstant('2026-12-17', settings.dayBoundaries, ber),
      to: dayStartInstant('2026-12-18', settings.dayBoundaries, ber),
    };
    const bands = qualityBands(
      bandsInput({
        softBlocks: [{ interval: { from: toInstant('2026-12-17', '12:00', ber), to: toInstant('2026-12-17', '13:00', ber) }, confidence: 0.82, name: 'Lunch?' }],
      }),
      visibleRange,
    );
    const breakBands = bands.filter((b) => b.quality === 'break');
    expect(breakBands.length).toBeGreaterThan(0);
    expect(breakBands[0]?.label).toContain('Lunch?');
    expect(breakBands[0]?.label).toContain('82');
  });

  it('produces a blocked band where a hard block sits', () => {
    const visibleRange: Interval = {
      from: dayStartInstant('2026-12-17', settings.dayBoundaries, ber),
      to: dayStartInstant('2026-12-18', settings.dayBoundaries, ber),
    };
    const bands = qualityBands(
      bandsInput({
        hardBlocks: [{ interval: { from: toInstant('2026-12-17', '10:00', ber), to: toInstant('2026-12-17', '10:30', ber) }, name: 'Commute' }],
      }),
      visibleRange,
    );
    const blocked = bands.filter((b) => b.quality === 'blocked');
    expect(blocked.length).toBeGreaterThan(0);
    expect(blocked[0]?.label).toBe('Commute');
  });

  it('treats night as a blocked band', () => {
    const visibleRange: Interval = {
      from: dayStartInstant('2026-12-17', settings.dayBoundaries, ber),
      to: dayStartInstant('2026-12-19', settings.dayBoundaries, ber),
    };
    const bands = qualityBands(bandsInput(), visibleRange);
    // night between 17th and 18th day zone should be blocked
    expect(bands.some((b) => b.quality === 'blocked' && b.label === 'Night')).toBe(true);
  });
});