// Quick-add createTaskAction optimistic behavior: scheduled tasks go to the
// calendar (not the unscheduled list) and ['task', id] is seeded as a
// TaskDetailDTO so offline opens work.
import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { TaskDTO, TaskDetailDTO } from '@prime/contracts';
import { getAction } from '../../api/actions.ts';
import { createTaskAction } from './actions.ts';

function draft(id: string, patch: Record<string, unknown> = {}) {
  return {
    body: { id, spaceId: 's-1', title: 'Quick', estimateMin: 30, ...patch },
  };
}

describe('createTaskAction optimistic', () => {
  it('puts a scheduled task into ["calendar", ...] not ["tasks", "unscheduled"]', () => {
    const qc = new QueryClient();
    qc.setQueryData(['tasks', 'unscheduled'], []);
    qc.setQueryData(['calendar', '2026-01-01', '2026-01-07'], { tasks: [], eventInstances: [], blocks: [], timeEntries: [] });

    const def = getAction(createTaskAction.name);
    def?.optimistic?.(qc, draft('t-q', { startAt: 1000, endAt: 2000 }));

    const cal = qc.getQueryData<{ tasks: TaskDTO[] }>(['calendar', '2026-01-01', '2026-01-07']);
    expect(cal?.tasks.some((t) => t.id === 't-q')).toBe(true);
    const unscheduled = qc.getQueryData<TaskDTO[]>(['tasks', 'unscheduled']);
    expect(unscheduled?.some((t) => t.id === 't-q')).toBe(false);
  });

  it('prepends an unscheduled task and seeds ["task", id] as TaskDetailDTO', () => {
    const qc = new QueryClient();
    qc.setQueryData(['tasks', 'unscheduled'], [{ id: 'old' }]);

    const def = getAction(createTaskAction.name);
    def?.optimistic?.(qc, draft('t-u'));

    const unscheduled = qc.getQueryData<TaskDTO[]>(['tasks', 'unscheduled']);
    expect(unscheduled?.[0]?.id).toBe('t-u');
    const detail = qc.getQueryData<TaskDetailDTO>(['task', 't-u']);
    expect(detail).toHaveProperty('task');
    expect(detail).toHaveProperty('activity');
    expect(detail).toHaveProperty('timeEntries');
    expect((detail as unknown as TaskDTO).title).toBeUndefined();
  });
});