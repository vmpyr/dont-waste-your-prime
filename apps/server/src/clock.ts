import type { EpochMs } from '@prime/contracts';

export interface Clock {
  now(): EpochMs;
}

export const systemClock: Clock = {
  now: () => Date.now(),
};

export function frozenClock(t: EpochMs): Clock {
  return { now: () => t };
}

/** Test helper: a clock whose instant can be advanced programmatically. */
export function settableClock(): SettableClock {
  let current = Date.now();
  return {
    clock: { now: () => current },
    set: (t) => {
      current = t;
    },
    advance: (ms) => {
      current += ms;
    },
  };
}

export interface SettableClock {
  clock: Clock;
  set(t: EpochMs): void;
  advance(ms: number): void;
}

export function clockFromConfig(cfg: { nodeEnv?: string; testNow?: EpochMs }): Clock {
  if (cfg.nodeEnv === 'test' && cfg.testNow != null) return frozenClock(cfg.testNow);
  return systemClock;
}