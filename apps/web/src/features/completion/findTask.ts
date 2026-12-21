// Shared task lookup across all task-containing caches (drawer, backlog, calendar).
import type { CalendarResponse, TaskDTO, TaskDetailDTO } from '@prime/contracts';
import { queryClient } from '../../app/queryClient.ts';

/** Locate a task in any cache — drawer detail, backlog, or a calendar view. */
export function findTaskAnywhere(taskId: string): TaskDTO | undefined {
  const detail = queryClient.getQueryData<TaskDetailDTO>(['task', taskId]);
  if (detail?.task) return detail.task;
  for (const view of ['unscheduled', 'overdue'] as const) {
    const found = queryClient
      .getQueryData<TaskDTO[]>(['tasks', view])
      ?.find((t) => t.id === taskId);
    if (found) return found;
  }
  const calendars = queryClient.getQueriesData<CalendarResponse>({ queryKey: ['calendar'] });
  for (const [, data] of calendars) {
    const found = data?.tasks.find((t) => t.id === taskId);
    if (found) return found;
  }
  return undefined;
}
