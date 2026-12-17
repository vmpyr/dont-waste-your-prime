import type { EpochMs, ReflectionKind, ReflectionReason } from '@prime/contracts';

export type CompletionTaskLike = {
  startAt: EpochMs | null;
  endAt: EpochMs | null;
  estimateMin: number;
};

export type CompletionSettings = {
  latePrefillMin: number;
  reflectionThreshold: number;
};

export type TimeEntryLike = { startAt: EpochMs };

export type ReflectionChipSet = { kind: 'early' | 'late' | 'both'; reasons: ReflectionReason[] };

const EARLY_REASONS: ReflectionReason[] = ['productive', 'overestimated', 'cut_short'];
const LATE_REASONS: ReflectionReason[] = ['underestimated', 'distracted', 'scope_grew'];

/** Prefill finishedAt (late-prefill uses the scheduled end). */
export function defaultFinishedAt(task: CompletionTaskLike, now: EpochMs, s: CompletionSettings): EpochMs {
  if (task.endAt != null && now > task.endAt + s.latePrefillMin * 60000) return task.endAt;
  return now;
}

/** First timer entry, else scheduled start (unless in the future),
 * else estimate before finishedAt. */
export function defaultStartedAt(task: CompletionTaskLike, timerEntries: TimeEntryLike[], finishedAt: EpochMs): EpochMs {
  const first = timerEntries.find((e) => e.startAt != null);
  if (first) return first.startAt;
  if (task.startAt != null && task.startAt <= finishedAt) return task.startAt;
  return finishedAt - task.estimateMin * 60000;
}

export function durationMin(finishedAt: EpochMs, startedAt: EpochMs): number {
  return Math.max(0, Math.round((finishedAt - startedAt) / 60000));
}

export function plannedMin(task: CompletionTaskLike): number {
  if (task.startAt != null && task.endAt != null) return Math.round((task.endAt - task.startAt) / 60000);
  return task.estimateMin;
}

/** (duration - planned) / planned. */
export function deviation(duration: number, planned: number): number {
  if (planned <= 0) return 0;
  return (duration - planned) / planned;
}

/** null within threshold; else 'early' | 'late'. */
export function reflectionKindFor(duration: number, planned: number, s: CompletionSettings): ReflectionKind | null {
  const dev = deviation(duration, planned);
  if (Math.abs(dev) > s.reflectionThreshold) return dev < 0 ? 'early' : 'late';
  return null;
}

/** Drawer chip set — editable any time. */
export function reflectionChipSet(duration: number, planned: number): ReflectionChipSet {
  if (duration < planned) return { kind: 'early', reasons: EARLY_REASONS };
  if (duration > planned) return { kind: 'late', reasons: LATE_REASONS };
  return { kind: 'both', reasons: [...EARLY_REASONS, ...LATE_REASONS] };
}