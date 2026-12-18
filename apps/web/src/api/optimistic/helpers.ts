// Generic optimistic cache helpers reused across actions.
// Operate on every task-containing cache shape defined in queryKeys.ts.
import type { QueryClient } from '@tanstack/react-query';
import type { CalendarResponse, TaskDTO, TaskDetailDTO } from '@prime/contracts';

interface UpcomingCache {
  days: Array<{ tasks: TaskDTO[] }>;
}

/** Replace a task by id in every task-containing cache. */
export function replaceTaskInCaches(queryClient: QueryClient, task: TaskDTO): void {
  // Calendar queries: replace in place, or append only when the task is visible
  // in that range (scheduled start, or an unscheduled task with a deadline).
  forEachQuery<CalendarResponse>(queryClient, 'calendar', (data) => {
    if (data.tasks.some((t) => t.id === task.id)) {
      return { ...data, tasks: data.tasks.map((t) => (t.id === task.id ? task : t)) };
    }
    const visible = task.startAt != null || (task.deadlineAt != null && task.status === 'unscheduled');
    if (!visible) return data;
    return { ...data, tasks: [...data.tasks, task] };
  });
  // Task list queries: unscheduled vs overdue are updated per view.
  const taskQueries = queryClient.getQueriesData<unknown>({ queryKey: ['tasks'] });
  for (const [key, data] of taskQueries) {
    if (data === undefined) continue;
    const list = data as TaskDTO[];
    const view = key[1];
    if (view === 'unscheduled') {
      if (task.status === 'unscheduled') {
        const exists = list.some((t) => t.id === task.id);
        queryClient.setQueryData(key, exists ? list.map((t) => (t.id === task.id ? task : t)) : [task, ...list]);
      } else {
        queryClient.setQueryData(key, list.filter((t) => t.id !== task.id));
      }
    } else if (view === 'overdue') {
      if (task.status === 'done' || task.status === 'skipped') {
        queryClient.setQueryData(key, list.filter((t) => t.id !== task.id));
      } else if (list.some((t) => t.id === task.id)) {
        queryClient.setQueryData(key, list.map((t) => (t.id === task.id ? task : t)));
      }
    }
  }
  forEachQuery<UpcomingCache>(queryClient, 'upcoming', (data) => ({
    ...data,
    days: data.days.map((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === task.id ? task : t)) })),
  }));
  // Always preserve the TaskDetailDTO shape: never overwrite ['task', id] with a bare task.
  queryClient.setQueryData<TaskDetailDTO>(['task', task.id], (prev) =>
    prev && typeof prev === 'object' && 'task' in prev
      ? { ...prev, task }
      : { task, activity: [], timeEntries: [] },
  );
}

/** Remove a task by id from every task-containing cache. */
export function removeTaskFromCaches(queryClient: QueryClient, id: string): void {
  forEachQuery(queryClient, 'calendar', (data: CalendarResponse) => ({
    ...data,
    tasks: data.tasks.filter((t) => t.id !== id),
  }));
  forEachQuery(queryClient, 'tasks', (data: TaskDTO[]) => data.filter((t) => t.id !== id));
  forEachQuery(queryClient, 'upcoming', (data: UpcomingCache) => ({
    ...data,
    days: data.days.map((d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== id) })),
  }));
  queryClient.removeQueries({ queryKey: ['task', id] });
}

/** Remove a full query-key root from the cache (used for destructive creates). */
export function removeRoot(queryClient: QueryClient, root: string): void {
  queryClient.removeQueries({ queryKey: [root] });
}

type Updater<T> = (data: T) => T;

/** Apply an updater to every cached query whose root matches `root`. */
function forEachQuery<T>(queryClient: QueryClient, root: string, updater: Updater<T>): void {
  const matches = queryClient.getQueriesData({ queryKey: [root] });
  for (const [key, data] of matches) {
    if (data !== undefined) queryClient.setQueryData(key, updater(data as T));
  }
}