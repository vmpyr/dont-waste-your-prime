import { describe, expect, it } from 'vitest';
import { toInstant } from '../time/helpers.ts';
import { buildProductivity } from './productivity.ts';
import { makeSettings } from './test-utils.ts';

const ber = 'Europe/Berlin';
const settings = makeSettings();
const now = toInstant('2026-12-16', '15:12', ber);

describe('buildProductivity', () => {
  it('returns all-zero matrix and hasHistory=false with no done tasks', () => {
    const { matrix, hasHistory } = buildProductivity([], 'exam', now, ber, settings.dayBoundaries);
    expect(matrix).toHaveLength(672);
    expect(matrix.every((v) => v === 0)).toBe(true);
    expect(hasHistory).toBe(false);
  });

  it('requires ≥5 done tasks for hasHistory', () => {
    const done = Array.from({ length: 4 }, (_, i) => ({
      spaceId: 'exam',
      actualStart: toInstant('2026-12-01', '09:00', ber) + i * 86400000,
      actualEnd: toInstant('2026-12-01', '09:30', ber) + i * 86400000,
    }));
    const { hasHistory } = buildProductivity(done, 'exam', now, ber, settings.dayBoundaries);
    expect(hasHistory).toBe(false);

    done.push({
      spaceId: 'exam',
      actualStart: toInstant('2026-12-08', '09:00', ber),
      actualEnd: toInstant('2026-12-08', '09:30', ber),
    });
    const { hasHistory: h2 } = buildProductivity(done, 'exam', now, ber, settings.dayBoundaries);
    expect(h2).toBe(true);
  });

  it('only counts the requested space', () => {
    const done = [
      { spaceId: 'fitness', actualStart: toInstant('2026-12-08', '09:00', ber), actualEnd: toInstant('2026-12-08', '10:00', ber) },
    ];
    const { matrix, hasHistory } = buildProductivity(done, 'exam', now, ber, settings.dayBoundaries);
    expect(matrix.every((v) => v === 0)).toBe(true);
    expect(hasHistory).toBe(false);
  });

  it('buckets actual minutes into the correct weekday bin and normalizes to 1.0', () => {
    // 30 min done at 09:00 on Tue 2026-12-08 → bin 36 of weekday index 1
    const done = [
      { spaceId: 'exam', actualStart: toInstant('2026-12-08', '09:00', ber), actualEnd: toInstant('2026-12-08', '09:30', ber) },
    ];
    const { matrix, hasHistory } = buildProductivity(done, 'exam', now, ber, settings.dayBoundaries);
    expect(hasHistory).toBe(false); // only 1 task
    const idx = 1 * 96 + 36;
    expect(matrix[idx]).toBe(1); // bins 36 and 37 each get 15 min; equal max → both 1
    expect(matrix[1 * 96 + 37]).toBe(1);
  });
});