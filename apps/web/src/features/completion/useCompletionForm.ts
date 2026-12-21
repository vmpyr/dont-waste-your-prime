// Completion form state: defaults via @prime/core/domain,
// duration editing moves startedAt, reflection chips only outside the threshold.
import { useMemo, useState } from 'react';
import {
  defaultFinishedAt,
  defaultStartedAt,
  deviation,
  durationMin,
  plannedMin,
  reflectionKindFor,
  type CompletionSettings,
} from '@prime/core/domain';
import { DEFAULT_SETTINGS, type ReflectionReason, type TaskDTO, type TimeEntryDTO } from '@prime/contracts';
import { useMe } from '../../hooks/useQueries.ts';

export type FinishedMode = 'now' | 'sched' | 'custom';

export interface CompletionDefaults {
  finishedAt: number;
  startedAt: number;
  duration: number;
  finishedMode: FinishedMode;
}

/**  — prefill finishedAt/startedAt/duration at popover open. */
export function computeCompletionDefaults(
  task: TaskDTO,
  timeEntries: TimeEntryDTO[],
  now: number,
  s: CompletionSettings,
): CompletionDefaults {
  const finishedAt = defaultFinishedAt(task, now, s);
  const startedAt = defaultStartedAt(task, timeEntries, finishedAt);
  const duration = Math.max(0, durationMin(finishedAt, startedAt));
  const finishedMode: FinishedMode = finishedAt === task.endAt && task.endAt != null ? 'sched': 'now';
  return { finishedAt, startedAt, duration, finishedMode };
}

export interface CompletionFormApi {
  finishedAt: number;
  finishedMode: FinishedMode;
  startedAt: number;
  duration: number;
  planned: number;
  diffMin: number;
  deviationPct: number;
  reflectionKind: 'early' | 'late' | null;
  reflectionReason: ReflectionReason | null;
  reflectionText: string;
  notesMd: string;
  templateValues: Record<string, unknown>;
  fromTimer: boolean;
  isUnscheduled: boolean;
  dirty: boolean;
  invalidRange: boolean;
  setFinishedMode: (mode: FinishedMode) => void;
  setCustomFinishedAt: (t: number) => void;
  setStartedAt: (t: number) => void;
  setDuration: (min: number) => void;
  setReflectionReason: (r: ReflectionReason | null) => void;
  setReflectionText: (s: string) => void;
  setNotesMd: (s: string) => void;
  setTemplateValue: (id: string, v: unknown) => void;
  reset: () => void;
}

export function useCompletionForm(
  task: TaskDTO,
  timeEntries: TimeEntryDTO[],
  opts?: { fromTimer?: boolean },
): CompletionFormApi {
  const { data: meData } = useMe();

  const s: CompletionSettings = useMemo(
    () => ({
      latePrefillMin: meData?.settings.latePrefillMin ?? DEFAULT_SETTINGS.latePrefillMin,
      reflectionThreshold: meData?.settings.reflectionThreshold ?? DEFAULT_SETTINGS.reflectionThreshold,
    }),
    [meData],
  );

  // "Now" at popover open — fixed per form mount (form is keyed by task).
  const [openAt] = useState(() => Date.now());
  const initial = useMemo(() => computeCompletionDefaults(task, timeEntries, openAt, s), []); // eslint-disable-line react-hooks/exhaustive-deps
  const isUnscheduled = task.startAt == null && task.endAt == null;
  const fromTimer = opts?.fromTimer ?? timeEntries.some((e) => e.endAt == null);

  const [finishedAt, setFinishedAtState] = useState(initial.finishedAt);
  const [finishedMode, setFinishedModeState] = useState<FinishedMode>(initial.finishedMode);
  const [startedAt, setStartedAtState] = useState(initial.startedAt);
  const [duration, setDurationState] = useState(initial.duration);
  const [reflectionReason, setReflectionReason] = useState<ReflectionReason | null>(null);
  const [reflectionText, setReflectionText] = useState('');
  const [notesMd, setNotesMd] = useState(task.notesMd ?? '');
  const [templateValues, setTemplateValues] = useState<Record<string, unknown>>(task.templateValues ?? {});

  const setFinishedAt = (t: number) => {
    setFinishedAtState(t);
    if (t < startedAt) {
      const keep = duration > 0 ? duration : plannedMin(task);
      setStartedAtState(t - keep * 60000);
      setDurationState(keep);
    } else {
      setDurationState(Math.max(0, durationMin(t, startedAt)));
    }
  };

  const setStartedAt = (t: number) => {
    setStartedAtState(t);
    setDurationState(Math.max(0, durationMin(finishedAt, t)));
  };

  const setDuration = (min: number) => {
    const d = Math.max(0, min);
    setDurationState(d);
    setStartedAtState(finishedAt - d * 60000);
  };

  const setFinishedMode = (mode: FinishedMode) => {
    setFinishedModeState(mode);
    if (mode === 'now') setFinishedAt(openAt);
    else if (mode === 'sched' && task.endAt != null) setFinishedAt(task.endAt);
  };

  const setCustomFinishedAt = (t: number) => {
    setFinishedModeState('custom');
    setFinishedAt(t);
  };

  const setTemplateValue = (id: string, v: unknown) => {
    setTemplateValues((prev) => ({ ...prev, [id]: v }));
  };

  const reset = () => {
    setFinishedAtState(initial.finishedAt);
    setFinishedModeState(initial.finishedMode);
    setStartedAtState(initial.startedAt);
    setDurationState(initial.duration);
    setReflectionReason(null);
    setReflectionText('');
    setNotesMd(task.notesMd ?? '');
    setTemplateValues(task.templateValues ?? {});
  };

  const planned = plannedMin(task);
  const dev = deviation(duration, planned);
  const reflectionKind = reflectionKindFor(duration, planned, s);
  const diffMin = duration - planned;
  const deviationPct = Math.round(dev * 100);

  const dirty =
    notesMd !== (task.notesMd ?? '') ||
    reflectionText !== '' ||
    reflectionReason != null ||
    startedAt !== initial.startedAt ||
    duration !== initial.duration ||
    finishedAt !== initial.finishedAt;

  const invalidRange = finishedAt < startedAt;

  return {
    finishedAt,
    finishedMode,
    startedAt,
    duration,
    planned,
    diffMin,
    deviationPct,
    reflectionKind,
    reflectionReason,
    reflectionText,
    notesMd,
    templateValues,
    fromTimer,
    isUnscheduled,
    dirty,
    invalidRange,
    setFinishedMode,
    setCustomFinishedAt,
    setStartedAt,
    setDuration,
    setReflectionReason,
    setReflectionText,
    setNotesMd,
    setTemplateValue,
    reset,
  };
}
