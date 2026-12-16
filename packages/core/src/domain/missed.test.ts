import { describe, expect, it } from 'vitest';
import { isMissed, missedAt } from './missed.ts';
import { toInstant } from '../time/helpers.ts';

const s = { missedGraceMin: 30 };
const ber = 'Europe/Berlin';

describe('isMissed / missedAt', () => {
  it('scheduled task missed after endAt + grace', () => {
    const endAt = toInstant('2026-12-16', '10:00', ber);
    const task = { status: 'scheduled' as const, endAt, deadlineAt: null, routineId: null };
    expect(isMissed(task, endAt + 29 * 60000, s)).toBe(false);
    expect(isMissed(task, endAt + 31 * 60000, s)).toBe(true);
    expect(missedAt(task, s)).toBe(endAt + 30 * 60000);
  });

  it('unscheduled non-routine task missed after deadline', () => {
    const deadlineAt = toInstant('2026-12-16', '23:59', ber);
    const task = { status: 'unscheduled' as const, endAt: null, deadlineAt, routineId: null };
    expect(isMissed(task, deadlineAt + 1, s)).toBe(true);
    expect(missedAt(task, s)).toBe(deadlineAt);
  });

  it('in_progress is never missed', () => {
    const endAt = toInstant('2026-12-16', '10:00', ber);
    const task = { status: 'in_progress' as const, endAt, deadlineAt: null, routineId: null };
    expect(isMissed(task, endAt + 10 * 60000, s)).toBe(false);
  });

  it('routine occurrences are not deadline-missed when unscheduled', () => {
    const deadlineAt = toInstant('2026-12-16', '23:59', ber);
    const task = { status: 'unscheduled' as const, endAt: null, deadlineAt, routineId: 'r1' };
    expect(isMissed(task, deadlineAt + 1, s)).toBe(false);
  });

  it('done / skipped are not missed', () => {
    const endAt = toInstant('2026-12-16', '10:00', ber);
    for (const status of ['done', 'skipped'] as const) {
      expect(isMissed({ status, endAt, deadlineAt: null, routineId: null }, endAt + 999, s)).toBe(false);
      expect(missedAt({ status, endAt, deadlineAt: null, routineId: null }, s)).toBeNull();
    }
  });
});