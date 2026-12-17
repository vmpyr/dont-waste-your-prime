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
  type CalendarResponse,
  type EventInstanceDTO,
  type TaskDTO,
} from '@prime/contracts';
import { defineAction, type ActionHandle } from '../../api/actions.ts';
import { replaceTaskInCaches } from '../../api/optimistic/helpers.ts';
import type { CalendarCreateBody } from './create/types.ts';

/** Apply an updater to every cached query whose root matches `root`. */
function forEachQuery<T>(queryClient: QueryClient, root: string, updater: (data: T) => T): void {
  const matches = queryClient.getQueriesData({ queryKey: [root] });
  for (const [key, data] of matches) {
    if (data !== undefined) queryClient.setQueryData(key, updater(data as T));
  }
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
): void {
  forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => ({
    ...data,
    eventInstances: data.eventInstances.map((e) =>
      e.eventId === eventId ? { ...e, startAt: from, endAt: to } : e,
    ),
  }));
}

function removeEventFromCalendarCaches(queryClient: QueryClient, key: string): void {
  forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => ({
    ...data,
    eventInstances: data.eventInstances.filter((e) => e.key !== key),
  }));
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
      moveEventInCalendarCaches(qc, body.params.id, body.body.startAt, body.body.endAt);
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
    forEachQuery<CalendarResponse>(qc, 'calendar', (data) => ({
      ...data,
      tasks: data.tasks.filter((t) => t.id !== id),
    }));
    forEachQuery<TaskDTO[]>(qc, 'tasks', (data) => data.filter((t) => t.id !== id));
    qc.removeQueries({ queryKey: ['task', id] });
  },
  invalidate: ['calendar', 'tasks', 'upcoming'],
  labelKey: 'calendar.context.delete',
});

export const calendarDeleteEventAction: ActionHandle<typeof deleteEvent> = defineAction({
  name: 'calendarDeleteEvent',
  endpoint: deleteEvent,
  optimistic: (qc, input) => {
    const body = input as { params: { id: string }; query?: { occurrence?: string } };
    const key = body.query?.occurrence;
    if (key) removeEventFromCalendarCaches(qc, `${body.params.id}@${key}`);
    else
      forEachQuery<CalendarResponse>(qc, 'calendar', (data) => ({
        ...data,
        eventInstances: data.eventInstances.filter((e) => e.eventId !== body.params.id),
      }));
  },
  invalidate: ['calendar', 'event'],
  labelKey: 'calendar.context.delete',
});
