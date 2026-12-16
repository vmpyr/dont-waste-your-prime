// Data hooks for the scheduling feature. Suggest/plan/context go through the
// shared client; in fixture mode they're computed client-side via core.
import { useQuery } from '@tanstack/react-query';
import {
  getTask,
  listTasks,
  planDayWeek,
  suggestTask,
  type PlanProposal,
  type PlanUnfit,
  type SuggestedSlot,
  type TaskDetailDTO,
  type UnfitReason,
} from '@prime/contracts';
import type { PlanFilters } from '@prime/core';
import { api } from '../../api/client.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import { fixturePlan, fixtureSuggest } from './fixture.ts';

const FIXTURES = import.meta.env.VITE_FIXTURES === '1';

/** Task detail (title/duration) for the popover header. */
export function useSuggestTask(taskId: string) {
  return useQuery({
    queryKey: queryKeys.task(taskId),
    queryFn: () => api(getTask, { params: { id: taskId } }).then((r) => r.data),
    enabled: taskId.length > 0,
  });
}

/** Top-3 slots for a task; `allowAfterDeadline` re-runs without the deadline rule. */
export function useSuggestSlots(taskId: string, allowAfterDeadline: boolean) {
  return useQuery<{ slots: SuggestedSlot[]; reasonIfEmpty: UnfitReason | null }>({
    queryKey: ['suggest', taskId, allowAfterDeadline],
    queryFn: () =>
      FIXTURES
        ? fixtureSuggest(taskId, allowAfterDeadline)
        : api(suggestTask, { body: { taskId, allowAfterDeadline } }).then((r) => r.data),
    enabled: taskId.length > 0,
  });
}

export interface PlanResponse {
  proposals: PlanProposal[];
  unfit: PlanUnfit[];
}

/** Proposals for a plan review session; nothing persisted until accept. */
export function usePlanProposals(scope: 'day' | 'week' | null, filters: PlanFilters) {
  return useQuery<PlanResponse>({
    queryKey: ['plan', scope, filters.onlyHighPriority ?? false, filters.onlyDeadlines ?? false],
    queryFn: () =>
      FIXTURES
        ? fixturePlan(scope as 'day' | 'week', filters)
        : api(planDayWeek, { body: { scope: scope as 'day' | 'week', filters } }).then((r) => r.data),
    enabled: scope != null,
  });
}

/** Unscheduled tasks that feed the plan items + proposal titles. */
export function usePlanTasks() {
  return useQuery({
    queryKey: queryKeys.tasksUnscheduled(),
    queryFn: () => api(listTasks, { query: { view: 'unscheduled' } }).then((r) => r.data),
  });
}

export type { TaskDetailDTO };
