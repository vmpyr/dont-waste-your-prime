// Timer actions (): start/stop/discard registered like the task actions in
// api/optimistic. The timer store is set on success (own-origin SSE is filtered).
import type { QueryClient } from '@tanstack/react-query';
import {
  discardTimer,
  newId,
  startTimer,
  stopTimer,
  type CalendarResponse,
  type TaskDTO,
  type TaskDetailDTO,
  type TimeEntryDTO,
  type TimerStateDTO,
} from '@prime/contracts';
import { transition, type TaskLike } from '@prime/core/domain';
import { defineAction, type ActionHandle } from '../../api/actions.ts';
import { replaceTaskInCaches } from '../../api/optimistic/helpers.ts';
import { useTimer } from '../../state/timer.ts';

const TASK_ROOTS = ['tasks', 'calendar', 'upcoming', 'task'] as const;

function toTaskLike(t: TaskDTO): TaskLike {
  return {
    status: t.status,
    startAt: t.startAt,
    endAt: t.endAt,
    estimateMin: t.estimateMin,
    routineId: t.routineId,
    deadlineAt: t.deadlineAt,
    deadlineAllDay: t.deadlineAllDay,
    actualStartAt: t.completion?.startedAt ?? null,
    finishedAt: t.completion?.finishedAt ?? null,
    actualDurationMin: t.completion?.durationMin ?? null,
    reflectionReason: t.completion?.reflectionReason ?? null,
    reflectionText: t.completion?.reflectionText ?? null,
    autoSkipped: t.completion?.autoSkipped ?? false,
    logged: t.completion?.logged ?? false,
    statusBeforeClose: null,
    notesMd: t.notesMd,
    templateValues: t.templateValues,
  };
}

function applyPatch(task: TaskDTO, patch: Partial<TaskLike>): TaskDTO {
  return {
    ...task,
    status: patch.status ?? task.status,
    startAt: patch.startAt !== undefined ? patch.startAt: task.startAt,
    endAt: patch.endAt !== undefined ? patch.endAt: task.endAt,
  };
}

function findTask(queryClient: QueryClient, id: string): TaskDTO | undefined {
  for (const view of ['unscheduled', 'overdue'] as const) {
    const list = queryClient.getQueryData<TaskDTO[]>(['tasks', view]);
    const found = list?.find((t) => t.id === id);
    if (found) return found;
  }
  const calendars = queryClient.getQueriesData<CalendarResponse>({ queryKey: ['calendar'] });
  for (const [, data] of calendars) {
    const found = data?.tasks.find((t) => t.id === id);
    if (found) return found;
  }
  const detail = queryClient.getQueryData<TaskDetailDTO>(['task', id]);
  if (detail?.task) return detail.task;
  return undefined;
}

function invalidateTasks(queryClient: QueryClient) {
  for (const root of TASK_ROOTS) queryClient.invalidateQueries({ queryKey: [root] });
  queryClient.invalidateQueries({ queryKey: ['timer'] });
}

interface PrevTimer {
  startedAt: number | null;
  taskId: string | null;
}

/** Snapshot the running timer state for rollback (undefined when idle). */
function snapshotTimer(): PrevTimer | undefined {
  const state = useTimer.getState();
  if (state.startedAt == null && state.taskId == null) return undefined;
  return { startedAt: state.startedAt, taskId: state.taskId };
}

function restoreTimer(input: unknown): void {
  const prev = (input as { __prevTimer?: PrevTimer }).__prevTimer;
  if (prev) useTimer.getState().setTimer(prev.startedAt, prev.taskId);
  else useTimer.getState().setTimer(null, null);
}

export const startTimerAction: ActionHandle<typeof startTimer> = defineAction({
  name: 'startTimerAction',
  endpoint: startTimer,
  optimistic: (qc, input) => {
    const taskId = (input as { body: { taskId: string } }).body.taskId;
    const now = Date.now();
    // Reflect the running timer immediately so the chip/Stop button appear
    // while offline.
    (input as { __prevTimer?: PrevTimer }).__prevTimer = snapshotTimer();
    (input as { __prevTimerQuery?: TimerStateDTO }).__prevTimerQuery =
      qc.getQueryData<TimerStateDTO>(['timer']);
    useTimer.getState().setTimer(now, taskId);
    const task = findTask(qc, taskId);
    if (!task) return;
    const result = transition(toTaskLike(task), { type: 'startTimer' }, { now });
    if (!result.ok) return;
    const patched = applyPatch(task, result.patch);
    replaceTaskInCaches(qc, patched);
    // Seed the ['timer'] query so TimerChip (which renders from this cache,
    // not the zustand store) appears immediately while offline.
    qc.setQueryData<TimerStateDTO>(['timer'], {
      task: { ...patched, timerRunning: true, status: 'in_progress' },
      entry: {
        id: newId(),
        taskId,
        startAt: now,
        endAt: null,
        source: 'timer',
        createdAt: now,
        updatedAt: now,
        version: 1,
      },
    });
  },
  onSuccess: (qc, data, input) => {
    const entry = data as TimeEntryDTO;
    const taskId = (input as { body: { taskId: string } }).body.taskId;
    useTimer.getState().setTimer(entry.startAt, taskId);
    const timer = qc.getQueryData<TimerStateDTO>(['timer']);
    if (timer?.task) {
      qc.setQueryData<TimerStateDTO>(['timer'], { ...timer, entry });
    }
    qc.invalidateQueries({ queryKey: ['timer'] });
  },
  rollback: (qc, input) => {
    restoreTimer(input);
    const prev = (input as { __prevTimerQuery?: TimerStateDTO }).__prevTimerQuery;
    if (prev) qc.setQueryData(['timer'], prev);
    invalidateTasks(qc);
  },
  invalidate: [...TASK_ROOTS],
});

export const stopTimerAction: ActionHandle<typeof stopTimer> = defineAction({
  name: 'stopTimerAction',
  endpoint: stopTimer,
  optimistic: (qc, input) => {
    (input as { __prevTimer?: PrevTimer }).__prevTimer = snapshotTimer();
    (input as { __prevTimerQuery?: TimerStateDTO }).__prevTimerQuery =
      qc.getQueryData<TimerStateDTO>(['timer']);
    useTimer.getState().setTimer(null, null);
    // Hide the top-bar TimerChip immediately while offline.
    qc.setQueryData<TimerStateDTO>(['timer'], { task: null, entry: null });
  },
  onSuccess: () => useTimer.getState().setTimer(null, null),
  rollback: (qc, input) => {
    restoreTimer(input);
    const prev = (input as { __prevTimerQuery?: TimerStateDTO }).__prevTimerQuery;
    if (prev) qc.setQueryData(['timer'], prev);
    invalidateTasks(qc);
  },
  invalidate: ['timer', ...TASK_ROOTS],
});

export const discardTimerAction: ActionHandle<typeof discardTimer> = defineAction({
  name: 'discardTimerAction',
  endpoint: discardTimer,
  optimistic: (qc, input) => {
    (input as { __prevTimer?: PrevTimer }).__prevTimer = snapshotTimer();
    (input as { __prevTimerQuery?: TimerStateDTO }).__prevTimerQuery =
      qc.getQueryData<TimerStateDTO>(['timer']);
    useTimer.getState().setTimer(null, null);
    // Hide the top-bar TimerChip immediately while offline.
    qc.setQueryData<TimerStateDTO>(['timer'], { task: null, entry: null });
  },
  onSuccess: () => useTimer.getState().setTimer(null, null),
  rollback: (qc, input) => {
    restoreTimer(input);
    const prev = (input as { __prevTimerQuery?: TimerStateDTO }).__prevTimerQuery;
    if (prev) qc.setQueryData(['timer'], prev);
    invalidateTasks(qc);
  },
  invalidate: ['timer', ...TASK_ROOTS],
});
