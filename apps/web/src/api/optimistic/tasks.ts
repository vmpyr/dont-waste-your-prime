// Optimistic task actions (schedule/unschedule/complete/skip/reopen) that
// feature WPs reuse. Each applies its optimistic patch via @prime/core/domain
// `transition`, replaces the entity in every task cache on success, and
// refetches on failure.
import type { QueryClient } from '@tanstack/react-query';
import {
  completeTask,
  reopenTask,
  scheduleTask,
  skipTask,
  unscheduleTask,
  type CalendarResponse,
  type ReflectionReason,
  type SkipReason,
  type TaskDTO,
  type TaskDetailDTO,
} from '@prime/contracts';
import { transition, type TaskLike } from '@prime/core/domain';
import { defineAction, type ActionHandle } from '../actions.ts';
import { replaceTaskInCaches } from './helpers.ts';

const TASK_ROOTS = ['tasks', 'calendar', 'upcoming', 'task'] as const;

/** Domain TaskLike subset for a TaskDTO (completion flattened). */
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
    statusBeforeClose: t.startAt != null && !t.completion?.logged ? 'scheduled' : 'unscheduled',
    notesMd: t.notesMd,
    templateValues: t.templateValues,
  };
}

/** Map a domain transition patch back onto a TaskDTO (completion flattened). */
function applyPatch(task: TaskDTO, patch: Partial<TaskLike>): TaskDTO {
  const closed = patch.status === 'done' || patch.status === 'skipped';
  return {
    ...task,
    status: patch.status ?? task.status,
    startAt: patch.startAt !== undefined ? patch.startAt : task.startAt,
    endAt: patch.endAt !== undefined ? patch.endAt : task.endAt,
    notesMd: patch.notesMd ?? task.notesMd,
    templateValues: patch.templateValues ?? task.templateValues,
    completion: closed
      ? {
          startedAt: patch.actualStartAt ?? task.completion?.startedAt ?? null,
          finishedAt: patch.finishedAt ?? task.completion?.finishedAt ?? null,
          durationMin: patch.actualDurationMin ?? task.completion?.durationMin ?? 0,
          reflectionKind: task.completion?.reflectionKind ?? null,
          reflectionReason: patch.reflectionReason ?? task.completion?.reflectionReason ?? null,
          reflectionText: patch.reflectionText ?? task.completion?.reflectionText ?? null,
          autoSkipped: patch.autoSkipped ?? task.completion?.autoSkipped ?? false,
          logged: patch.logged ?? task.completion?.logged ?? false,
        }
      : null,
  };
}

/** Find a task in any task-containing cache so we can optimistically patch it. */
function findTask(queryClient: QueryClient, id: string): TaskDTO | undefined {
  const detail = queryClient.getQueryData<TaskDetailDTO>(['task', id]);
  if (detail?.task) return detail.task;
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

function optimisticFor(action: Parameters<typeof transition>[1]) {
  return (queryClient: QueryClient, input: { params: { id: string } }) => {
    const task = findTask(queryClient, input.params.id);
    if (!task) return;
    const result = transition(toTaskLike(task), action, { now: Date.now() });
    if (result.ok) replaceTaskInCaches(queryClient, applyPatch(task, result.patch));
  };
}

function rollback(queryClient: QueryClient) {
  for (const root of TASK_ROOTS) queryClient.invalidateQueries({ queryKey: [root] });
}

interface ScheduleBody {
  startAt: number;
  endAt: number;
}
interface CompleteBody {
  finishedAt: number;
  startedAt: number;
  reflectionReason?: ReflectionReason;
  reflectionText?: string;
  notesMd?: string;
}
interface SkipBody {
  reason: SkipReason;
  text?: string;
}

export const scheduleTaskAction: ActionHandle<typeof scheduleTask> = defineAction({
  name: 'scheduleTask',
  endpoint: scheduleTask,
  optimistic: (qc, input) => {
    const body = input as { params: { id: string }; body: ScheduleBody };
    optimisticFor({ type: 'schedule', startAt: body.body.startAt, endAt: body.body.endAt })(qc, body);
  },
  onSuccess: (qc, data) => replaceTaskInCaches(qc, data as TaskDTO),
  rollback,
  invalidate: [...TASK_ROOTS],
});

export const unscheduleTaskAction: ActionHandle<typeof unscheduleTask> = defineAction({
  name: 'unscheduleTask',
  endpoint: unscheduleTask,
  optimistic: (qc, input) => optimisticFor({ type: 'unschedule' })(qc, input as { params: { id: string } }),
  onSuccess: (qc, data) => replaceTaskInCaches(qc, data as TaskDTO),
  rollback,
  invalidate: [...TASK_ROOTS],
});

export const completeTaskAction: ActionHandle<typeof completeTask> = defineAction({
  name: 'completeTask',
  endpoint: completeTask,
  optimistic: (qc, input) => {
    const body = input as { params: { id: string }; body: CompleteBody };
    optimisticFor({
      type: 'complete',
      payload: {
        finishedAt: body.body.finishedAt,
        startedAt: body.body.startedAt,
        reflectionReason: body.body.reflectionReason,
        reflectionText: body.body.reflectionText,
        notesMd: body.body.notesMd,
      },
    })(qc, body);
  },
  onSuccess: (qc, data) => replaceTaskInCaches(qc, data as TaskDTO),
  rollback,
  // Routine stats change when an occurrence is closed.
  invalidate: [...TASK_ROOTS, 'timer', 'routines', 'routine'],
});

export const skipTaskAction: ActionHandle<typeof skipTask> = defineAction({
  name: 'skipTask',
  endpoint: skipTask,
  optimistic: (qc, input) => {
    const body = input as { params: { id: string }; body: SkipBody };
    optimisticFor({ type: 'skip', reason: body.body.reason, text: body.body.text })(qc, body);
  },
  onSuccess: (qc, data) => replaceTaskInCaches(qc, data as TaskDTO),
  rollback,
  invalidate: [...TASK_ROOTS, 'routines', 'routine'],
});

export const reopenTaskAction: ActionHandle<typeof reopenTask> = defineAction({
  name: 'reopenTask',
  endpoint: reopenTask,
  optimistic: (qc, input) => optimisticFor({ type: 'reopen' })(qc, input as { params: { id: string } }),
  onSuccess: (qc, data) => replaceTaskInCaches(qc, data as TaskDTO),
  rollback,
  invalidate: [...TASK_ROOTS, 'timer', 'routines', 'routine'],
});