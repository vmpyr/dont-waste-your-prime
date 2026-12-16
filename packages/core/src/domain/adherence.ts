import type { SkipReason, TaskStatus } from '@prime/contracts';

export type AdherenceOccurrence = {
  status: TaskStatus;
  skipReason?: SkipReason | null;
};

function isIgnored(o: AdherenceOccurrence): boolean {
  return o.status === 'skipped' && o.skipReason === 'not_needed';
}

/** done / counted (0..1); null when nothing is counted. */
export function adherence(occurrences: AdherenceOccurrence[]): number | null {
  const counted = occurrences.filter((o) => !isIgnored(o));
  if (counted.length === 0) return null;
  const done = counted.filter((o) => o.status === 'done').length;
  return done / counted.length;
}

/** Trailing consecutive 'done' run from the most recent counted occurrence. */
export function currentStreak(occurrences: AdherenceOccurrence[]): number {
  let streak = 0;
  for (let i = occurrences.length - 1; i >= 0; i--) {
    const o = occurrences[i];
    if (!o || isIgnored(o)) continue;
    if (o.status === 'done') streak++;
    else break;
  }
  return streak;
}

/** Longest consecutive 'done' run (not_needed skips ignored). */
export function bestStreak(occurrences: AdherenceOccurrence[]): number {
  let best = 0;
  let run = 0;
  for (const o of occurrences) {
    if (isIgnored(o)) continue;
    if (o.status === 'done') {
      run++;
      if (run > best) best = run;
    } else {
      run = 0;
    }
  }
  return best;
}