// Quick-add create actions (offline-capable): optimistic creates for tasks and
// events that seed the detail caches so they open offline and support stacked
// follow-up edits/schedules/completions.
import type { QueryClient } from '@tanstack/react-query';
import {
  createEvent,
  createRoutine,
  createTask,
  type CalendarResponse,
  type EventDTO,
  type EventInstanceDTO,
  type TaskDTO,
  type TaskDetailDTO,
  type TaskDraft,
} from '@prime/contracts';
import { defineAction, type ActionHandle } from '../../api/actions.ts';
import { replaceTaskInCaches } from '../../api/optimistic/helpers.ts';

const TASK_ROOTS = ['tasks', 'calendar', 'upcoming', 'task'] as const;
const EVENT_ROOTS = ['calendar', 'event'] as const;

function forEachQuery<T>(queryClient: QueryClient, root: string, updater: (data: T) => T): void {
  const matches = queryClient.getQueriesData({ queryKey: [root] });
  for (const [key, data] of matches) {
    if (data !== undefined) queryClient.setQueryData(key, updater(data as T));
  }
}

/** Build a complete TaskDTO from the quick-add draft (server-default fields). */
function taskFromDraft(body: TaskDraft & { id: string }): TaskDTO {
  const now = Date.now();
  const notesMd = body.notesMd ?? '';
  return {
    id: body.id,
    spaceId: body.spaceId,
    projectId: body.projectId ?? null,
    title: body.title,
    notesMd,
    templateValues: body.templateValues ?? {},
    estimateMin: body.estimateMin ?? 60,
    startAt: body.startAt ?? null,
    endAt: body.endAt ?? null,
    deadlineAt: body.deadlineAt ?? null,
    deadlineAllDay: body.deadlineAllDay ?? false,
    priority: body.priority ?? 3,
    status: body.startAt != null && body.endAt != null ? 'scheduled' : 'unscheduled',
    remindersMode: body.remindersMode ?? 'inherit',
    reminders: body.reminders ?? [],
    routineId: null,
    occurrenceDate: null,
    periodKey: null,
    detached: false,
    completion: null,
    missed: false,
    missedAt: null,
    autoSkipAt: null,
    nightPlaced: false,
    hasNotes: Boolean(notesMd),
    timerRunning: false,
    version: 1,
    updatedAt: now,
  };
}

function addTaskToCaches(queryClient: QueryClient, task: TaskDTO): void {
  if (task.status === 'scheduled') {
    forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => {
      const exists = data.tasks.some((t) => t.id === task.id);
      return exists ? data : { ...data, tasks: [...data.tasks, task] };
    });
  } else {
    const list = queryClient.getQueryData<TaskDTO[]>(['tasks', 'unscheduled']);
    if (list && !list.some((t) => t.id === task.id)) {
      queryClient.setQueryData(['tasks', 'unscheduled'], [task, ...list]);
    }
    // Unscheduled tasks with a deadline still surface on the calendar grid.
    if (task.deadlineAt != null) {
      forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => {
        const exists = data.tasks.some((t) => t.id === task.id);
        return exists ? data : { ...data, tasks: [...data.tasks, task] };
      });
    }
  }
  // Seed the detail so the freshly-created task opens offline.
  queryClient.setQueryData<TaskDetailDTO>(['task', task.id], (prev) =>
    prev && typeof prev === 'object' && 'task' in prev
      ? { ...prev, task }
      : { task, activity: [], timeEntries: [] },
  );
}

function optimizeTaskCreate(queryClient: QueryClient, input: unknown): void {
  const body = (input as { body: TaskDraft & { id: string } }).body;
  if (!body?.id) return;
  addTaskToCaches(queryClient, taskFromDraft(body));
}

export const createTaskAction: ActionHandle<typeof createTask> = defineAction({
  name: 'createTaskAction',
  endpoint: createTask,
  optimistic: optimizeTaskCreate,
  onSuccess: (qc, data) => replaceTaskInCaches(qc, data as TaskDTO),
  rollback: (qc) => {
    for (const root of TASK_ROOTS) qc.invalidateQueries({ queryKey: [root] });
  },
  invalidate: [...TASK_ROOTS, 'spaces', 'routines'],
});

/** Build a complete EventDTO + instance from the quick-add draft. */
function eventFromDraft(body: Record<string, unknown> & { id: string; spaceId: string; title: string }): EventDTO {
  const now = Date.now();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const startAt = (body.startAt as number | null | undefined) ?? null;
  const endAt = (body.endAt as number | null | undefined) ?? null;
  return {
    id: body.id,
    spaceId: body.spaceId,
    projectId: (body.projectId as string | null | undefined) ?? null,
    title: body.title,
    notesMd: (body.notesMd as string | undefined) ?? '',
    allDay: (body.allDay as boolean | undefined) ?? false,
    floating: (body.floating as boolean | undefined) ?? false,
    busy: (body.busy as boolean | undefined) ?? true,
    tz: (body.tz as string | undefined) ?? tz,
    startAt,
    endAt,
    startLocal: (body.startLocal as string | null | undefined) ?? null,
    endLocal: (body.endLocal as string | null | undefined) ?? null,
    startDate: (body.startDate as string | null | undefined) ?? null,
    endDate: (body.endDate as string | null | undefined) ?? null,
    recurrence: null,
    sinceYear: null,
    sinceLabel: null,
    remindersMode: (body.remindersMode as EventDTO['remindersMode']) ?? 'inherit',
    reminders: (body.reminders as EventDTO['reminders']) ?? [],
    icsUid: null,
    seriesParentId: null,
    overrides: [],
    createdAt: now,
    updatedAt: now,
    version: 1,
  };
}

function addEventToCaches(queryClient: QueryClient, event: EventDTO): void {
  const startAt = event.startAt ?? Date.now();
  const endAt = event.endAt ?? startAt;
  const instance: EventInstanceDTO = {
    key: event.id,
    eventId: event.id,
    spaceId: event.spaceId,
    projectId: event.projectId,
    title: event.title,
    notesMd: event.notesMd,
    allDay: event.allDay,
    floating: event.floating,
    busy: event.busy,
    startAt,
    endAt,
    startDate: event.startDate,
    endDate: event.endDate,
    recurring: false,
    sinceLabel: null,
    remindersMode: event.remindersMode,
    reminders: event.reminders,
    version: event.version,
  };
  forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => {
    const exists = data.eventInstances.some((e) => e.key === instance.key);
    return exists ? data : { ...data, eventInstances: [...data.eventInstances, instance] };
  });
  queryClient.setQueryData<EventDTO>(['event', event.id], event);
}

function optimizeEventCreate(queryClient: QueryClient, input: unknown): void {
  const body = (input as { body: Record<string, unknown> & { id: string; spaceId: string; title: string } }).body;
  if (!body?.id) return;
  addEventToCaches(queryClient, eventFromDraft(body));
}

export const createEventAction: ActionHandle<typeof createEvent> = defineAction({
  name: 'createEventAction',
  endpoint: createEvent,
  optimistic: optimizeEventCreate,
  onSuccess: (qc, data) => {
    const ev = data as EventDTO;
    qc.setQueryData<EventDTO>(['event', ev.id], ev);
  },
  rollback: (qc) => {
    for (const root of EVENT_ROOTS) qc.invalidateQueries({ queryKey: [root] });
  },
  invalidate: [...EVENT_ROOTS, 'upcoming', 'spaces'],
});

export const createRoutineAction: ActionHandle<typeof createRoutine> = defineAction({
  name: 'createRoutineAction',
  endpoint: createRoutine,
  invalidate: ['routines', 'calendar', 'tasks', 'spaces'],
});