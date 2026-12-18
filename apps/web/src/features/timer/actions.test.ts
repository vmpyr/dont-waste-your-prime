// Timer actions update useTimer AND the ['timer'] query cache optimistically and
// restore both on rollback (TimerChip renders from the query cache).
import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TaskDTO, TimerStateDTO } from '@prime/contracts';
import { getAction } from '../../api/actions.ts';
import { useTimer } from '../../state/timer.ts';
// Import to trigger action registration (module side effect).
import './actions.ts';

const now = Date.now();

function task(overrides: Partial<TaskDTO> = {}): TaskDTO {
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

function runningTimer(): TimerStateDTO {
  return {
    task: task({ status: 'in_progress', timerRunning: true }),
    entry: {
      id: 'e-1',
      taskId: 't-1',
      startAt: now - 60000,
      endAt: null,
      source: 'timer',
      createdAt: now - 60000,
      updatedAt: now - 60000,
      version: 1,
    },
  };
}

function withTimer(startedAt: number | null, taskId: string | null) {
  useTimer.getState().setTimer(startedAt, taskId);
}

describe('timer actions', () => {
  beforeEach(() => {
    useTimer.getState().clear();
    vi.restoreAllMocks();
  });

  it('startTimerAction sets the timer optimistically', () => {
    const qc = new QueryClient();
    qc.setQueryData(['tasks', 'unscheduled'], [task()]);
    withTimer(null, null);
    const def = getAction('startTimerAction');
    def?.optimistic?.(qc, { body: { taskId: 't-1' } });
    const state = useTimer.getState();
    expect(state.taskId).toBe('t-1');
    expect(state.startedAt).not.toBeNull();
    const timer = qc.getQueryData<TimerStateDTO>(['timer']);
    expect(timer?.task?.id).toBe('t-1');
    expect(timer?.task?.timerRunning).toBe(true);
    expect(timer?.task?.status).toBe('in_progress');
    expect(timer?.entry?.taskId).toBe('t-1');
    expect(timer?.entry?.endAt).toBeNull();
  });

  it('startTimerAction rollback restores the previous idle timer', () => {
    const qc = new QueryClient();
    withTimer(null, null);
    const def = getAction('startTimerAction');
    const input = { body: { taskId: 't-1' } };
    def?.optimistic?.(qc, input as never);
    def?.rollback?.(qc, input as never);
    expect(useTimer.getState().startedAt).toBeNull();
    expect(useTimer.getState().taskId).toBeNull();
  });

  it('stopTimerAction sets timer null optimistically', () => {
    const qc = new QueryClient();
    withTimer(now - 60000, 't-9');
    qc.setQueryData(['timer'], runningTimer());
    const def = getAction('stopTimerAction');
    def?.optimistic?.(qc, {});
    expect(useTimer.getState().startedAt).toBeNull();
    expect(useTimer.getState().taskId).toBeNull();
    const timer = qc.getQueryData<TimerStateDTO>(['timer']);
    expect(timer?.task).toBeNull();
    expect(timer?.entry).toBeNull();
  });

  it('stopTimerAction rollback restores the prior running timer', () => {
    const qc = new QueryClient();
    withTimer(now - 60000, 't-9');
    const prevTimerQuery = runningTimer();
    qc.setQueryData(['timer'], prevTimerQuery);
    const def = getAction('stopTimerAction');
    const input = {};
    def?.optimistic?.(qc, input as never);
    def?.rollback?.(qc, input as never);
    expect(useTimer.getState().startedAt).toBe(now - 60000);
    expect(useTimer.getState().taskId).toBe('t-9');
    const timer = qc.getQueryData<TimerStateDTO>(['timer']);
    expect(timer?.task?.id).toBe('t-1');
    expect(timer?.entry?.id).toBe('e-1');
  });

  it('discardTimerAction clears and restores on rollback', () => {
    const qc = new QueryClient();
    withTimer(now - 120000, 't-3');
    qc.setQueryData(['timer'], runningTimer());
    const def = getAction('discardTimerAction');
    const input = {};
    def?.optimistic?.(qc, input as never);
    expect(useTimer.getState().startedAt).toBeNull();
    expect(qc.getQueryData<TimerStateDTO>(['timer'])?.task).toBeNull();
    def?.rollback?.(qc, input as never);
    expect(useTimer.getState().taskId).toBe('t-3');
    expect(qc.getQueryData<TimerStateDTO>(['timer'])?.entry?.id).toBe('e-1');
  });
});