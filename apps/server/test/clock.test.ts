import { describe, expect, it } from 'vitest';
import {
  clockFromConfig,
  frozenClock,
  settableClock,
  systemClock,
} from '../src/clock.ts';

describe('clock', () => {
  it('systemClock returns a number epoch ms', () => {
    const t = systemClock.now();
    expect(typeof t).toBe('number');
    expect(t).toBeGreaterThan(0);
  });

  it('frozenClock is constant', () => {
    const c = frozenClock(12345);
    expect(c.now()).toBe(12345);
    expect(c.now()).toBe(12345);
  });

  it('settableClock advances and rewinds', () => {
    const s = settableClock();
    const t0 = s.clock.now();
    s.advance(5000);
    expect(s.clock.now()).toBe(t0 + 5000);
    s.set(42);
    expect(s.clock.now()).toBe(42);
  });

  it('clockFromConfig freezes only in test env with testNow', () => {
    expect(clockFromConfig({ nodeEnv: 'test', testNow: 9 }).now()).toBe(9);
    expect(clockFromConfig({ nodeEnv: 'test' }).now()).toBeGreaterThan(0);
    expect(clockFromConfig({ nodeEnv: 'production', testNow: 9 }).now()).toBeGreaterThan(0);
  });
});