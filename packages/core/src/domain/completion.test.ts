import { describe, expect, it } from 'vitest';
import {
  defaultFinishedAt,
  defaultStartedAt,
  deviation,
  durationMin,
  plannedMin,
  reflectionChipSet,
  reflectionKindFor,
} from './completion.ts';
import { toInstant } from '../time/helpers.ts';

const ber = 'Europe/Berlin';
const s = { latePrefillMin: 360, reflectionThreshold: 0.25 };

describe('completion defaults', () => {
  const now = toInstant('2026-12-16', '12:00', ber);

  it('defaultFinishedAt is now within late-prefill window', () => {
    const task = { startAt: null, endAt: toInstant('2026-12-16', '11:00', ber), estimateMin: 60 };
    expect(defaultFinishedAt(task, now, s)).toBe(now);
  });

  it('defaultFinishedAt late-prefills to scheduled end', () => {
    const end = toInstant('2026-12-16', '08:00', ber);
    const task = { startAt: null, endAt: end, estimateMin: 60 };
    // 15:00 is more than 6h (latePrefillMin 360) after 08:00 end
    const late = toInstant('2026-12-16', '15:00', ber);
    expect(defaultFinishedAt(task, late, s)).toBe(end);
  });

  it('defaultStartedAt prefers first timer entry, then startAt, then estimate', () => {
    const finished = toInstant('2026-12-16', '12:00', ber);
    const firstTimer = toInstant('2026-12-16', '10:00', ber);
    expect(defaultStartedAt({ startAt: toInstant('2026-12-16', '09:00', ber), endAt: null, estimateMin: 60 }, [{ startAt: firstTimer }], finished)).toBe(firstTimer);
    expect(defaultStartedAt({ startAt: toInstant('2026-12-16', '09:00', ber), endAt: null, estimateMin: 60 }, [], finished)).toBe(toInstant('2026-12-16', '09:00', ber));
    expect(defaultStartedAt({ startAt: null, endAt: null, estimateMin: 60 }, [], finished)).toBe(finished - 60 * 60000);
  });

  it('defaultStartedAt falls back to the estimate when the scheduled start is in the future', () => {
    const finished = toInstant('2026-12-16', '12:00', ber);
    const future = toInstant('2026-12-16', '18:00', ber);
    // A future scheduled start would put finishedAt < startedAt (negative duration).
    expect(defaultStartedAt({ startAt: future, endAt: future + 3600000, estimateMin: 60 }, [], finished)).toBe(finished - 60 * 60000);
  });

  it('durationMin rounds to minutes', () => {
    const a = toInstant('2026-12-16', '10:00', ber);
    const b = toInstant('2026-12-16', '11:30', ber);
    expect(durationMin(b, a)).toBe(90);
  });

  it('durationMin clamps to zero', () => {
    const a = toInstant('2026-12-16', '11:30', ber);
    const b = toInstant('2026-12-16', '10:00', ber);
    expect(durationMin(b, a)).toBe(0);
  });

  it('plannedMin uses end-start when scheduled else estimate', () => {
    expect(plannedMin({ startAt: toInstant('2026-12-16', '10:00', ber), endAt: toInstant('2026-12-16', '12:30', ber), estimateMin: 60 })).toBe(150);
    expect(plannedMin({ startAt: null, endAt: null, estimateMin: 45 })).toBe(45);
  });
});

describe('deviation / reflectionKindFor / reflectionChipSet', () => {
  it('deviation', () => {
    expect(deviation(60, 60)).toBe(0);
    expect(deviation(45, 60)).toBeCloseTo(-0.25);
    expect(deviation(90, 60)).toBeCloseTo(0.5);
  });

  it('reflectionKindFor respects the threshold', () => {
    expect(reflectionKindFor(60, 60, s)).toBeNull();
    expect(reflectionKindFor(44, 60, s)).toBe('early'); // -26.7% > 25%
    expect(reflectionKindFor(50, 60, s)).toBeNull(); // -16.7% within
    expect(reflectionKindFor(90, 60, s)).toBe('late');
  });

  it('reflectionChipSet by duration vs planned', () => {
    expect(reflectionChipSet(45, 60)).toEqual({ kind: 'early', reasons: ['productive', 'overestimated', 'cut_short'] });
    expect(reflectionChipSet(90, 60)).toEqual({ kind: 'late', reasons: ['underestimated', 'distracted', 'scope_grew'] });
    expect(reflectionChipSet(60, 60).kind).toBe('both');
    expect(reflectionChipSet(60, 60).reasons).toHaveLength(6);
  });
});