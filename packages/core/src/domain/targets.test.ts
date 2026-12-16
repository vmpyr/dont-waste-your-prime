import { describe, expect, it } from 'vitest';
import type { TargetTask } from './targets.ts';
import { targets } from './targets.ts';
import { toInstant } from '../time/helpers.ts';

const ber = 'Europe/Berlin';
const week = {
  from: toInstant('2026-12-14', '00:00', ber),
  to: toInstant('2026-12-21', '00:00', ber),
};

const t = (over: Partial<TargetTask>): TargetTask => ({
  status: 'unscheduled',
  startAt: null,
  endAt: null,
  estimateMin: 60,
  finishedAt: null,
  actualDurationMin: null,
  ...over,
});

describe('targets', () => {
  it('sums actual duration of done tasks finished in week', () => {
    const res = targets(
      [
        t({ status: 'done', finishedAt: toInstant('2026-12-15', '10:00', ber), actualDurationMin: 45 }),
        t({ status: 'done', finishedAt: toInstant('2026-12-13', '10:00', ber), actualDurationMin: 999 }), // outside
        t({ status: 'done', finishedAt: null, actualDurationMin: 30 }), // no finishedAt
      ],
      week,
    );
    expect(res.done).toBe(45);
  });

  it('sums planned minutes of tasks started in week (status ≠ skipped)', () => {
    const res = targets(
      [
        t({ status: 'scheduled', startAt: toInstant('2026-12-15', '09:00', ber), endAt: toInstant('2026-12-15', '11:00', ber), estimateMin: 5 }),
        t({ status: 'scheduled', startAt: toInstant('2026-12-15', '14:00', ber), endAt: null, estimateMin: 30 }),
        t({ status: 'skipped', startAt: toInstant('2026-12-15', '14:00', ber), endAt: null, estimateMin: 999 }), // excluded
        t({ status: 'scheduled', startAt: toInstant('2026-12-22', '09:00', ber) }), // outside
      ],
      week,
    );
    expect(res.planned).toBe(120 + 30);
  });
});