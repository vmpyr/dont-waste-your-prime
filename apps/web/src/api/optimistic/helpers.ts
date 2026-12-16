// Generic optimistic cache helpers reused across actions.
// Operate on every task-containing cache shape defined in queryKeys.ts.
import type { QueryClient } from '@tanstack/react-query';
import type { CalendarResponse, TaskDTO } from '@prime/contracts';

interface UpcomingCache {
  days: Array<{ tasks: TaskDTO[] }>;
}

/** Replace a task by id in every task-containing cache. */
export function replaceTaskInCaches(queryClient: QueryClient, task: TaskDTO): void {
  forEachQuery(queryClient, 'calendar', (data: CalendarResponse) => ({
    ...data,
    tasks: data.tasks.map((t) => (t.id === task.id ? task : t)),
  }));
  forEachQuery(queryClient, 'tasks', (data: TaskDTO[]) =>
    data.map((t) => (t.id === task.id ? task : t)),
  );
  forEachQuery(queryClient, 'upcoming', (data: UpcomingCache) => ({
    ...data,
    days: data.days.map((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === task.id ? task : t)) })),
  }));
  queryClient.setQueryData<TaskDTO>(['task', task.id], () => task);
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