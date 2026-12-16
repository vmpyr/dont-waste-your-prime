// Feature-local query hooks for the sidebar lists (server data never copied
// into local state — the query cache stays the single source of truth).
import { useQuery } from '@tanstack/react-query';
import {
  getTargets,
  getUpcoming,
  listRoutines,
  listTasks,
  type LocalDate,
} from '@prime/contracts';
import { api } from '../../api/client.ts';
import { queryKeys } from '../../api/queryKeys.ts';

export function useUnscheduledTasks() {
  return useQuery({
    queryKey: queryKeys.tasksUnscheduled(),
    queryFn: () => api(listTasks, { query: { view: 'unscheduled' } }).then((r) => r.data),
  });
}

export function useOverdueTasks() {
  return useQuery({
    queryKey: queryKeys.tasksOverdue(),
    queryFn: () => api(listTasks, { query: { view: 'overdue' } }).then((r) => r.data),
  });
}

export function useUpcoming(days: number) {
  return useQuery({
    queryKey: queryKeys.upcoming(days),
    queryFn: () => api(getUpcoming, { query: { days } }).then((r) => r.data),
  });
}

export function useTargets(week: LocalDate) {
  return useQuery({
    queryKey: queryKeys.targets(week),
    queryFn: () => api(getTargets, { query: { week } }).then((r) => r.data),
  });
}

export function useRoutines() {
  return useQuery({
    queryKey: queryKeys.routines(),
    queryFn: () => api(listRoutines, {}).then((r) => r.data),
  });
}
