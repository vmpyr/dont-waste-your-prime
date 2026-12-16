//  timer elapsed formatting .
import { describe, expect, it } from 'vitest';
import { formatElapsed } from './format.ts';

describe('formatElapsed', () => {
  it('zero', () => {
    expect(formatElapsed(0)).toBe('00:00:00');
  });

  it('41m 12s', () => {
    expect(formatElapsed((41 * 60 + 12) * 1000)).toBe('00:41:12');
  });

  it('1h 12m', () => {
    expect(formatElapsed((72 * 60) * 1000)).toBe('01:12:00');
  });

  it('clamps negatives to zero', () => {
    expect(formatElapsed(-5000)).toBe('00:00:00');
  });

  it('over 24h keeps counting hours', () => {
    expect(formatElapsed((25 * 3600 + 7) * 1000)).toBe('25:00:07');
  });
});
