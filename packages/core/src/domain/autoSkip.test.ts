import { describe, expect, it } from 'vitest';
import { autoSkipAt } from './autoSkip.ts';
import { toInstant } from '../time/helpers.ts';

const s = { missedGraceMin: 30, autoSkipAfterMin: 1440 };
const ber = 'Europe/Berlin';

describe('autoSkipAt', () => {
  it('is endAt + grace + autoSkipAfter', () => {
    const end = toInstant('2026-12-16', '10:00', ber);
    expect(autoSkipAt({ status: 'scheduled', endAt: end }, s)).toBe(end + (30 + 1440) * 60000);
  });

  it('null for non-scheduled or missing endAt', () => {
    expect(autoSkipAt({ status: 'done', endAt: 0 }, s)).toBeNull();
    expect(autoSkipAt({ status: 'scheduled', endAt: null }, s)).toBeNull();
  });
});