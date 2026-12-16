// Re-rendering now-clock (1s for timer, 30s for now-line).
import { useEffect, useState } from 'react';
import { useTimer } from '../state/timer.ts';

/**
 * Returns the current epoch-ms, refreshed every `intervalMs`. When a running
 * timer exists it re-renders each second regardless of the interval.
 */
export function useNow(intervalMs = 30_000): number {
  const timerTick = useTimer((s) => s.tick);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const effective = timerTick > 0 ? 1000 : intervalMs;
    const id = setInterval(() => setNow(Date.now()), effective);
    return () => clearInterval(id);
  }, [intervalMs, timerTick]);

  return now;
}