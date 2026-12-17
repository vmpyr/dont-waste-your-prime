// Timer actions (): start/stop/discard registered like the task actions in
// api/optimistic. The timer store is set on success (own-origin SSE is filtered).
import type { QueryClient } from '@tanstack/react-query';
import {
  discardTimer,
  startTimer,
  stopTimer,
  type CalendarResponse,
  type TaskDTO,
  type TimeEntryDTO,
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
  return undefined;
}

function invalidateTasks(queryClient: QueryClient) {
  for (const root of TASK_ROOTS) queryClient.invalidateQueries({ queryKey: [root] });
  queryClient.invalidateQueries({ queryKey: ['timer'] });
}

export const startTimerAction: ActionHandle<typeof startTimer> = defineAction({
  name: 'startTimerAction',
  endpoint: startTimer,
  optimistic: (qc, input) => {
    const taskId = (input as { body: { taskId: string } }).body.taskId;
    const task = findTask(qc, taskId);
    if (!task) return;
    const result = transition(toTaskLike(task), { type: 'startTimer' }, { now: Date.now() });
    if (result.ok) replaceTaskInCaches(qc, applyPatch(task, result.patch));
  },
  onSuccess: (qc, data, input) => {
    const entry = data as TimeEntryDTO;
    const taskId = (input as { body: { taskId: string } }).body.taskId;
    useTimer.getState().setTimer(entry.startAt, taskId);
    qc.invalidateQueries({ queryKey: ['timer'] });
  },
  rollback: (qc) => invalidateTasks(qc),
  invalidate: [...TASK_ROOTS],
});

export const stopTimerAction: ActionHandle<typeof stopTimer> = defineAction({
  name: 'stopTimerAction',
  endpoint: stopTimer,
  onSuccess: () => useTimer.getState().setTimer(null, null),
  rollback: (qc) => invalidateTasks(qc),
  invalidate: ['timer', ...TASK_ROOTS],
});

export const discardTimerAction: ActionHandle<typeof discardTimer> = defineAction({
  name: 'discardTimerAction',
  endpoint: discardTimer,
  onSuccess: () => useTimer.getState().setTimer(null, null),
  rollback: (qc) => invalidateTasks(qc),
  invalidate: ['timer', ...TASK_ROOTS],
});
