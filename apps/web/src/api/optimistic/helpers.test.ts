// replaceTaskInCaches must always preserve the TaskDetailDTO shape at ['task', id].
import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { TaskDTO, TaskDetailDTO } from '@prime/contracts';
import { replaceTaskInCaches } from './helpers.ts';

function task(overrides: Partial<TaskDTO> = {}): TaskDTO {
  const now = Date.now();
  return {
    id: 't-1',
    spaceId: 's-1',
    projectId: null,
    title: 'Task',
    notesMd: '',
    templateValues: {},
    estimateMin: 60,
    startAt: null,
    endAt: null,
    deadlineAt: null,
    deadlineAllDay: false,
    priority: 3,
    status: 'unscheduled',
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
    ...overrides,
  };
}

describe('replaceTaskInCaches', () => {
  it('preserves TaskDetailDTO shape at ["task", id]', () => {
    const qc = new QueryClient();
    const detail: TaskDetailDTO = { task: task(), activity: [{ id: 'a-1', taskId: 't-1', at: 1, kind: 'created', data: null }], timeEntries: [] };
    qc.setQueryData(['task', 't-1'], detail);

    replaceTaskInCaches(qc, task({ title: 'Renamed' }));

    const cached = qc.getQueryData<TaskDetailDTO>(['task', 't-1']);
    expect(cached).toBeDefined();
    expect(cached).toHaveProperty('task');
    expect(cached).toHaveProperty('activity');
    expect(cached).toHaveProperty('timeEntries');
    // activity/timeEntries preserved, task replaced
    expect(cached?.task.title).toBe('Renamed');
    expect(cached?.activity).toHaveLength(1);
    expect(cached?.timeEntries).toEqual([]);
    // never a bare TaskDTO
    expect((cached as unknown as TaskDTO).title).toBeUndefined();
  });

  it('seeds a fresh TaskDetailDTO when none was cached', () => {
    const qc = new QueryClient();
    replaceTaskInCaches(qc, task({ title: 'New' }));
    const cached = qc.getQueryData<TaskDetailDTO>(['task', 't-1']);
    expect(cached).toEqual({ task: expect.objectContaining({ title: 'New' }), activity: [], timeEntries: [] });
  });

  it('adds an unscheduled task to ["tasks", "unscheduled"] and removes it when scheduled', () => {
    const qc = new QueryClient();
    qc.setQueryData(['tasks', 'unscheduled'], [task({ id: 't-2' })]);
    qc.setQueryData(['tasks', 'overdue'], [task({ id: 't-3' })]);

    replaceTaskInCaches(qc, task({ id: 't-9', status: 'unscheduled' }));
    const unscheduled = qc.getQueryData<TaskDTO[]>(['tasks', 'unscheduled']);
    expect(unscheduled?.some((t) => t.id === 't-9')).toBe(true);

    // Schedule it → it leaves the unscheduled list.
    replaceTaskInCaches(qc, task({ id: 't-9', status: 'scheduled', startAt: 1000, endAt: 2000 }));
    const after = qc.getQueryData<TaskDTO[]>(['tasks', 'unscheduled']);
    expect(after?.some((t) => t.id === 't-9')).toBe(false);
  });

  it('removes done/skipped tasks from overdue but keeps unscheduled ones', () => {
    const qc = new QueryClient();
    qc.setQueryData(['tasks', 'overdue'], [task({ id: 't-4' })]);

    replaceTaskInCaches(qc, task({ id: 't-4', status: 'done' }));
    expect(qc.getQueryData<TaskDTO[]>(['tasks', 'overdue'])).toEqual([]);

    qc.setQueryData(['tasks', 'overdue'], [task({ id: 't-5' })]);
    replaceTaskInCaches(qc, task({ id: 't-5', status: 'unscheduled' }));
    expect(qc.getQueryData<TaskDTO[]>(['tasks', 'overdue'])?.[0]?.id).toBe('t-5');
  });
});