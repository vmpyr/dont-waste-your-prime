// Calendar-scope mutation actions: inline create, event move, delete.
// Registered at module import (CalendarScreen is lazy, so registration happens
// before any of these actions can be triggered).
import type { QueryClient } from '@tanstack/react-query';
import {
  createEvent,
  createTask,
  deleteEvent,
  deleteTask,
  patchEvent,
  restoreEvent,
  restoreTask,
  newId,
  type CalendarResponse,
  type EventDTO,
  type EventInstanceDTO,
  type TaskDTO,
} from '@prime/contracts';
import { defineAction, type ActionHandle } from '../../api/actions.ts';
import { replaceTaskInCaches } from '../../api/optimistic/helpers.ts';
import { enqueue, registerCallbacks, type OutboxItem } from '../../api/outbox.ts';
import type { CalendarCreateBody } from './create/types.ts';

const TASK_ROOTS = ['tasks', 'calendar', 'upcoming'] as const;
const EVENT_ROOTS = ['calendar', 'event'] as const;

/** Apply an updater to every cached query whose root matches `root`. */
function forEachQuery<T>(queryClient: QueryClient, root: string, updater: (data: T) => T): void {
  const matches = queryClient.getQueriesData({ queryKey: [root] });
  for (const [key, data] of matches) {
    if (data !== undefined) queryClient.setQueryData(key, updater(data as T));
  }
}

/** Enqueue an undo inverse item with a success invalidate (delete undo). */
function enqueueInverse(queryClient: QueryClient, roots: readonly string[], item: Omit<OutboxItem, 'mutationId' | 'createdAt' | 'attempts'>): void {
  const mutationId = newId();
  registerCallbacks(mutationId, {
    onSuccess: () => {
      for (const root of roots) queryClient.invalidateQueries({ queryKey: [root] });
    },
  });
  void enqueue({ ...item, mutationId, createdAt: Date.now(), attempts: 0 });
}

function taskFromDraft(body: CalendarCreateBody & { id: string }): TaskDTO {
  const now = Date.now();
  return {
    id: body.id,
    spaceId: body.spaceId,
    projectId: null,
    title: body.title,
    notesMd: '',
    templateValues: {},
    estimateMin: body.estimateMin ?? 60,
    startAt: body.startAt ?? null,
    endAt: body.endAt ?? null,
    deadlineAt: null,
    deadlineAllDay: false,
    priority: 3,
    status: body.startAt != null ? 'scheduled' : 'unscheduled',
    remindersMode: 'inherit',
    reminders: [],
    routineId: null,
    occurrenceDate: null,
    periodKey: null,
    detached: false,
    completion: null,
    missed: false,
    missedAt: null,
    autoSkipAt: null,
    nightPlaced: false,
    hasNotes: false,
    timerRunning: false,
    version: 1,
    updatedAt: now,
  };
}

function addTaskToCalendarCaches(queryClient: QueryClient, task: TaskDTO): void {
  forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => ({
    ...data,
    tasks: [...data.tasks, task],
  }));
  if (task.startAt == null) {
    forEachQuery<TaskDTO[]>(queryClient, 'tasks', (data) => [...data, task]);
  }
  queryClient.setQueryData<TaskDTO>(['task', task.id], task);
}

function moveEventInCalendarCaches(
  queryClient: QueryClient,
  eventId: string,
  from: number,
  to: number,
  occurrence?: string,
): void {
  forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => ({
    ...data,
    eventInstances: data.eventInstances.map((e) => {
      if (e.eventId !== eventId) return e;
      // A scoped occurrence drag only moves that one instance.
      if (occurrence && e.key !== `${eventId}@${occurrence}`) return e;
      return { ...e, startAt: from, endAt: to };
    }),
  }));
}

function removeEventFromCalendarCaches(queryClient: QueryClient, key: string): void {
  forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => ({
    ...data,
    eventInstances: data.eventInstances.filter((e) => e.key !== key),
  }));
}

function removeTaskFromCalendarCaches(queryClient: QueryClient, id: string): void {
  forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => ({
    ...data,
    tasks: data.tasks.filter((t) => t.id !== id),
  }));
}

/** Re-insert a restored occurrence instance into the calendar caches. */
function reinsertEventInstanceInCalendarCaches(queryClient: QueryClient, inst: EventInstanceDTO): void {
  forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => {
    const exists = data.eventInstances.some((e) => e.key === inst.key);
    return exists ? data : { ...data, eventInstances: [...data.eventInstances, inst] };
  });
}

/** Re-insert a soft-deleted task into every task-containing cache (undo). */
function reinsertTaskInAllCaches(queryClient: QueryClient, task: TaskDTO): void {
  forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => {
    const exists = data.tasks.some((t) => t.id === task.id);
    return exists ? data : { ...data, tasks: [...data.tasks, task] };
  });
  forEachQuery<TaskDTO[]>(queryClient, 'tasks', (data) =>
    data.some((t) => t.id === task.id) ? data : [...data, task],
  );
  queryClient.setQueryData<TaskDTO>(['task', task.id], task);
}

export const calendarCreateTaskAction: ActionHandle<typeof createTask> = defineAction({
  name: 'calendarCreateTask',
  endpoint: createTask,
  optimistic: (qc, input) => {
    const body = input as { body: CalendarCreateBody & { id: string } };
    addTaskToCalendarCaches(qc, taskFromDraft(body.body));
  },
  onSuccess: (qc, data) => replaceTaskInCaches(qc, data as TaskDTO),
  invalidate: ['calendar', 'tasks', 'upcoming'],
  labelKey: 'calendar.kind.task',
});

export const calendarCreateEventAction: ActionHandle<typeof createEvent> = defineAction({
  name: 'calendarCreateEvent',
  endpoint: createEvent,
  optimistic: (qc, input) => {
    const body = input as { body: CalendarCreateBody & { id: string } };
    const instance: EventInstanceDTO = {
      key: body.body.id,
      eventId: body.body.id,
      spaceId: body.body.spaceId,
      projectId: null,
      title: body.body.title,
      notesMd: '',
      allDay: false,
      floating: false,
      busy: true,
      startAt: body.body.startAt ?? 0,
      endAt: body.body.endAt ?? body.body.startAt ?? 0,
      startDate: null,
      endDate: null,
      recurring: false,
      sinceLabel: null,
      remindersMode: 'inherit',
      reminders: [],
      version: 1,
    };
    forEachQuery<CalendarResponse>(qc, 'calendar', (data) => ({
      ...data,
      eventInstances: [...data.eventInstances, instance],
    }));
  },
  invalidate: ['calendar', 'event'],
  labelKey: 'calendar.kind.event',
});

export const calendarMoveEventAction: ActionHandle<typeof patchEvent> = defineAction({
  name: 'calendarMoveEvent',
  endpoint: patchEvent,
  optimistic: (qc, input) => {
    const body = input as {
      params: { id: string };
      body: { startAt?: number; endAt?: number };
      query?: { occurrence?: string; scope?: string };
    };
    if (body.body.startAt != null && body.body.endAt != null) {
      moveEventInCalendarCaches(
        qc,
        body.params.id,
        body.body.startAt,
        body.body.endAt,
        body.query?.occurrence,
      );
    }
  },
  invalidate: ['calendar', 'event'],
  labelKey: 'calendar.drag.moved',
});

export const calendarDeleteTaskAction: ActionHandle<typeof deleteTask> = defineAction({
  name: 'calendarDeleteTask',
  endpoint: deleteTask,
  optimistic: (qc, input) => {
    const id = (input as { params: { id: string } }).params.id;
    removeTaskFromCalendarCaches(qc, id);
    forEachQuery<TaskDTO[]>(qc, 'tasks', (data) => data.filter((t) => t.id !== id));
    qc.removeQueries({ queryKey: ['task', id] });
  },
  inverse: (qc, input) => {
    const { params, snapshot } = input as { params: { id: string }; snapshot?: TaskDTO };
    if (snapshot) {
      reinsertTaskInAllCaches(qc, snapshot);
      enqueueInverse(qc, TASK_ROOTS, {
        path: restoreTask.path,
        method: restoreTask.method,
        body: {},
        params,
      });
    } else {
      for (const root of TASK_ROOTS) qc.invalidateQueries({ queryKey: [root] });
    }
  },
  invalidate: ['calendar', 'tasks', 'upcoming'],
  labelKey: 'calendar.context.delete',
});

export const calendarDeleteEventAction: ActionHandle<typeof deleteEvent> = defineAction({
  name: 'calendarDeleteEvent',
  endpoint: deleteEvent,
  optimistic: (qc, input) => {
    const body = input as { params: { id: string }; query?: { occurrence?: string } };
    const occurrence = body.query?.occurrence;
    if (occurrence) removeEventFromCalendarCaches(qc, `${body.params.id}@${occurrence}`);
    else
      forEachQuery<CalendarResponse>(qc, 'calendar', (data) => ({
        ...data,
        eventInstances: data.eventInstances.filter((e) => e.eventId !== body.params.id),
      }));
  },
  inverse: (qc, input) => {
    const { params, query, snapshot } = input as {
      params: { id: string };
      query?: { occurrence?: string };
      snapshot?: EventInstanceDTO | EventDTO;
    };
    const occurrence = query?.occurrence;
    if (occurrence) {
      // Undo an occurrence delete: revive the instance + un-cancel the override.
      if (snapshot) reinsertEventInstanceInCalendarCaches(qc, snapshot as EventInstanceDTO);
      enqueueInverse(qc, EVENT_ROOTS, {
        path: patchEvent.path,
        method: patchEvent.method,
        body: {},
        params,
        query: { scope: 'this', occurrence },
      });
    } else {
      // Undo a series delete: restore the soft-deleted event (+ children).
      enqueueInverse(qc, EVENT_ROOTS, {
        path: restoreEvent.path,
        method: restoreEvent.method,
        body: {},
        params,
      });
    }
  },
  invalidate: ['calendar', 'event'],
  labelKey: 'calendar.context.delete',
});
