// Quick-add create actions ( offline-capable): optimistic prepend for tasks,
// invalidation for events/routines (server DTOs differ from drafts).
import type { QueryClient } from '@tanstack/react-query';
import { createEvent, createRoutine, createTask, type TaskDTO } from '@prime/contracts';
import { defineAction } from '../../api/actions.ts';

function optimizeTaskCreate(queryClient: QueryClient, input: unknown): void {
  const body = (input as { body: TaskDTO }).body;
  if (!body?.id) return;
  const list = queryClient.getQueryData<TaskDTO[]>(['tasks', 'unscheduled']);
  if (list) queryClient.setQueryData(['tasks', 'unscheduled'], [body, ...list]);
}

defineAction({
  name: 'createTaskAction',
  endpoint: createTask,
  optimistic: optimizeTaskCreate,
  invalidate: ['tasks', 'calendar', 'upcoming', 'spaces', 'routines'],
});

defineAction({
  name: 'createEventAction',
  endpoint: createEvent,
  invalidate: ['event', 'calendar', 'upcoming', 'spaces'],
});

defineAction({
  name: 'createRoutineAction',
  endpoint: createRoutine,
  invalidate: ['routines', 'calendar', 'tasks', 'spaces'],
});
