// Optimistic cache helpers for drawer actions. These mirror the
// shared helpers in api/optimistic/ but cover event/routine/space/time-entry
// caches, which the shared helpers don't touch.
import type { QueryClient } from '@tanstack/react-query';
import type {
  CalendarResponse,
  EventDTO,
  RoutineDTO,
  SpaceDTO,
  TaskDTO,
  TaskDetailDTO,
  TimeEntryDTO,
} from '@prime/contracts';

interface UpcomingCache {
  days: Array<{ tasks: TaskDTO[] }>;
}

type Updater<T> = (data: T) => T;

function forEachQuery<T>(queryClient: QueryClient, root: string, updater: Updater<T>): void {
  const matches = queryClient.getQueriesData({ queryKey: [root] });
  for (const [key, data] of matches) {
    if (data !== undefined) queryClient.setQueryData(key, updater(data as T));
  }
}

// ---- tasks ---------------------------------------------------------------

/** Merge a partial patch into a task; completion edits deep-merge. */
function mergeTask(t: TaskDTO, patch: Partial<TaskDTO>): TaskDTO {
  const merged = { ...t, ...patch, version: t.version + 1 };
  if (patch.completion && t.completion) {
    merged.completion = { ...t.completion, ...patch.completion };
  }
  return merged;
}

/** Merge a partial patch into the task in every task-containing cache. */
export function patchTaskInCaches(queryClient: QueryClient, id: string, patch: Partial<TaskDTO>): void {
  forEachQuery<TaskDTO[]>(queryClient, 'tasks', (data) =>
    data.map((t) => (t.id === id ? mergeTask(t, patch) : t)),
  );
  forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => ({
    ...data,
    tasks: data.tasks.map((t) => (t.id === id ? mergeTask(t, patch) : t)),
  }));
  forEachQuery<UpcomingCache>(queryClient, 'upcoming', (data) => ({
    ...data,
    days: data.days.map((d) => ({
      ...d,
      tasks: d.tasks.map((t) => (t.id === id ? mergeTask(t, patch) : t)),
    })),
  }));
  const detail = queryClient.getQueryData<TaskDetailDTO>(['task', id]);
  if (detail?.task) {
    queryClient.setQueryData<TaskDetailDTO>(['task', id], {
      ...detail,
      task: mergeTask(detail.task, patch),
    });
  }
}

/** Replace the task wholesale (server response) without a version bump. */
export function replaceTaskInAllCaches(queryClient: QueryClient, task: TaskDTO): void {
  forEachQuery<TaskDTO[]>(queryClient, 'tasks', (data) => data.map((t) => (t.id === task.id ? task : t)));
  forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => ({
    ...data,
    tasks: data.tasks.map((t) => (t.id === task.id ? task : t)),
  }));
  forEachQuery<UpcomingCache>(queryClient, 'upcoming', (data) => ({
    ...data,
    days: data.days.map((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === task.id ? task : t)) })),
  }));
  const detail = queryClient.getQueryData<TaskDetailDTO>(['task', task.id]);
  if (detail?.task) {
    queryClient.setQueryData<TaskDetailDTO>(['task', task.id], { ...detail, task });
  }
}

export function removeTaskFromAllCaches(queryClient: QueryClient, id: string): void {
  forEachQuery<TaskDTO[]>(queryClient, 'tasks', (data) => data.filter((t) => t.id !== id));
  forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => ({
    ...data,
    tasks: data.tasks.filter((t) => t.id !== id),
  }));
  forEachQuery<UpcomingCache>(queryClient, 'upcoming', (data) => ({
    ...data,
    days: data.days.map((d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== id) })),
  }));
  queryClient.removeQueries({ queryKey: ['task', id] });
}

/** Re-insert a task into every cache (delete undo). */
export function reinsertTaskInAllCaches(queryClient: QueryClient, task: TaskDTO): void {
  if (task.status === 'unscheduled') {
    const list = queryClient.getQueryData<TaskDTO[]>(['tasks', 'unscheduled']);
    if (list && !list.some((t) => t.id === task.id)) {
      queryClient.setQueryData(['tasks', 'unscheduled'], [...list, task]);
    }
  }
  forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => {
    const exists = data.tasks.some((t) => t.id === task.id);
    return exists ? data : { ...data, tasks: [...data.tasks, task] };
  });
  queryClient.setQueryData<TaskDetailDTO>(['task', task.id], (prev) =>
    prev && typeof prev === 'object' && 'task' in prev
      ? { ...prev, task }
      : { task, activity: [], timeEntries: [] },
  );
}

// ---- time entries --------------------------------------------------------

function replaceTimeEntries(
  queryClient: QueryClient,
  taskId: string,
  update: Updater<TimeEntryDTO[]>,
): void {
  const detail = queryClient.getQueryData<TaskDetailDTO>(['task', taskId]);
  if (detail) {
    queryClient.setQueryData<TaskDetailDTO>(['task', taskId], { ...detail, timeEntries: update(detail.timeEntries) });
  }
  forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => ({
    ...data,
    timeEntries: data.timeEntries.some((e) => e.taskId === taskId)
      ? update(data.timeEntries.filter((e) => e.taskId === taskId)).concat(
          data.timeEntries.filter((e) => e.taskId !== taskId),
        )
      : data.timeEntries,
  }));
}

export function addTimeEntryInCaches(queryClient: QueryClient, taskId: string, entry: TimeEntryDTO): void {
  replaceTimeEntries(queryClient, taskId, (list) => {
    const idx = list.findIndex((e) => e.id === entry.id);
    if (idx === -1) return [...list, entry];
    const next = [...list];
    next[idx] = entry;
    return next;
  });
}

export function patchTimeEntryInCaches(
  queryClient: QueryClient,
  taskId: string,
  id: string,
  patch: Partial<TimeEntryDTO>,
): void {
  replaceTimeEntries(queryClient, taskId, (list) =>
    list.map((e) => (e.id === id ? { ...e, ...patch, version: e.version + 1 } : e)),
  );
}

export function removeTimeEntryFromCaches(queryClient: QueryClient, taskId: string, id: string): void {
  replaceTimeEntries(queryClient, taskId, (list) => list.filter((e) => e.id !== id));
}

// ---- events ---------------------------------------------------------------

export function patchEventInCaches(queryClient: QueryClient, event: EventDTO): void {
  queryClient.setQueryData<EventDTO>(['event', event.id], event);
  const nonRecurring = event.recurrence == null;
  forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => ({
    ...data,
    eventInstances: data.eventInstances.map((e) =>
      e.eventId === event.id && nonRecurring
        ? {
            ...e,
            title: event.title,
            notesMd: event.notesMd,
            busy: event.busy,
            allDay: event.allDay,
            floating: event.floating,
            spaceId: event.spaceId,
            projectId: event.projectId,
            startAt: event.startAt ?? e.startAt,
            endAt: event.endAt ?? e.endAt,
            startDate: event.startDate,
            endDate: event.endDate,
            version: event.version,
          }
        : e,
    ),
  }));
}

export function removeEventFromCaches(queryClient: QueryClient, id: string): void {
  forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => ({
    ...data,
    eventInstances: data.eventInstances.filter((e) => e.eventId !== id),
  }));
  queryClient.removeQueries({ queryKey: ['event', id] });
}

export function reinsertEventInCaches(queryClient: QueryClient, event: EventDTO): void {
  queryClient.setQueryData<EventDTO>(['event', event.id], event);
}

// ---- routines -------------------------------------------------------------

export function patchRoutineInCaches(queryClient: QueryClient, routine: RoutineDTO): void {
  replaceRoutineInAllCaches(queryClient, routine);
}

/** Replace a routine in the list + detail caches (server response). */
export function replaceRoutineInAllCaches(queryClient: QueryClient, routine: RoutineDTO): void {
  forEachQuery<RoutineDTO[]>(queryClient, 'routines', (data) =>
    data.map((r) => (r.id === routine.id ? routine : r)),
  );
  queryClient.setQueryData<RoutineDTO>(['routine', routine.id], routine);
}

export function removeRoutineFromCaches(queryClient: QueryClient, id: string): void {
  forEachQuery<RoutineDTO[]>(queryClient, 'routines', (data) => data.filter((r) => r.id !== id));
  queryClient.removeQueries({ queryKey: ['routine', id] });
}

export function reinsertRoutineInCaches(queryClient: QueryClient, routine: RoutineDTO): void {
  forEachQuery<RoutineDTO[]>(queryClient, 'routines', (data) =>
    data.some((r) => r.id === routine.id) ? data : [...data, routine],
  );
  queryClient.setQueryData<RoutineDTO>(['routine', routine.id], routine);
}

// ---- spaces / projects ----------------------------------------------------

export function replaceSpaceInCaches(queryClient: QueryClient, space: SpaceDTO): void {
  forEachQuery<SpaceDTO[]>(queryClient, 'spaces', (data) => data.map((s) => (s.id === space.id ? space : s)));
}

export function addSpaceToCaches(queryClient: QueryClient, space: SpaceDTO): void {
  forEachQuery<SpaceDTO[]>(queryClient, 'spaces', (data) =>
    data.some((s) => s.id === space.id) ? data : [...data, space],
  );
}

export function removeSpaceFromCaches(queryClient: QueryClient, id: string): void {
  forEachQuery<SpaceDTO[]>(queryClient, 'spaces', (data) => data.filter((s) => s.id !== id));
}
