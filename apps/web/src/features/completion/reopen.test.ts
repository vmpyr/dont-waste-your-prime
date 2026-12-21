//: reopening a done/skipped task pushes an undo inverse and shows an Undo toast.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TaskDTO } from '@prime/contracts';
import { useToasts } from '../../state/toasts.ts';
import { useUndo, undoLast } from '../../state/undo.ts';
import { reopenTaskWithUndo } from './reopen.ts';

const runCalls = vi.hoisted(() => [] as Array<{ name: string; input: unknown }>);
vi.mock('./runAction.ts', () => ({
  runAction: (handle: { name: string }, input: unknown) => {
    runCalls.push({ name: handle.name, input });
  },
}));
vi.mock('../../i18n/index.ts', () => ({
  default: {
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && 'title' in opts ? `${key} ${String(opts.title ?? '')}` : key,
  },
}));

function baseTask(p: Partial<TaskDTO> & Pick<TaskDTO, 'id'>): TaskDTO {
  return {
    spaceId: 'sp-1',
    projectId: null,
    title: 'Write report',
    notesMd: '',
    templateValues: {},
    estimateMin: 60,
    startAt: 1_000_000,
    endAt: 4_600_000,
    deadlineAt: null,
    deadlineAllDay: false,
    priority: 3,
    status: 'done',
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
    updatedAt: 1_000_000,
    ...p,
  } as TaskDTO;
}

describe('reopenTaskWithUndo', () => {
  beforeEach(() => {
    runCalls.length = 0;
    useUndo.getState().clear();
    useToasts.setState({ toasts: [] });
  });

  it('reopens a done task and restores it via completeTask on undo', async () => {
    const task = baseTask({
      id: 't-done',
      title: 'Write report',
      notesMd: 'final notes',
      templateValues: { mood: 'good' },
      completion: {
        startedAt: 1_000,
        finishedAt: 5_000,
        durationMin: 67,
        reflectionKind: 'late',
        reflectionReason: 'underestimated',
        reflectionText: 'ran long',
        autoSkipped: false,
        logged: false,
      },
    });

    reopenTaskWithUndo('t-done', task);

    expect(runCalls[0]).toEqual({
      name: 'reopenTask',
      input: { params: { id: 't-done' }, body: {} },
    });

    const entries = useUndo.getState().entries;
    expect(entries).toHaveLength(1);
    expect(entries[0]?.label).toBe('completion:undo');

    const toast = useToasts.getState().toasts[0];
    expect(toast?.message).toContain('Write report');
    expect(toast?.actions).toHaveLength(1);
    expect(toast?.actions?.[0]?.label).toBe('completion:undo');

    await entries[0]?.inverse();

    expect(runCalls[1]).toEqual({
      name: 'completeTask',
      input: {
        params: { id: 't-done' },
        body: {
          startedAt: 1_000,
          finishedAt: 5_000,
          reflectionReason: 'underestimated',
          reflectionText: 'ran long',
          notesMd: 'final notes',
          templateValues: { mood: 'good' },
        },
      },
    });
  });

  it('reopens a skipped task and restores it via skipTask on undo', async () => {
    const task = baseTask({
      id: 't-skip',
      title: 'Skip me',
      status: 'skipped',
      completion: {
        startedAt: null,
        finishedAt: null,
        durationMin: 0,
        reflectionKind: null,
        reflectionReason: 'deprioritized',
        reflectionText: 'later',
        autoSkipped: false,
        logged: false,
      },
    });

    reopenTaskWithUndo('t-skip', task);

    expect(runCalls[0]).toEqual({
      name: 'reopenTask',
      input: { params: { id: 't-skip' }, body: {} },
    });

    const toast = useToasts.getState().toasts[0];
    expect(toast?.actions?.[0]?.label).toBe('completion:undo');
    toast?.actions?.[0]?.onClick();
    await Promise.resolve();

    expect(runCalls[1]).toEqual({
      name: 'skipTask',
      input: {
        params: { id: 't-skip' },
        body: { reason: 'deprioritized', text: 'later' },
      },
    });
  });

  it('falls back to no_reason when a skipped task has no reason', async () => {
    const task = baseTask({
      id: 't-skip-2',
      status: 'skipped',
      completion: {
        startedAt: null,
        finishedAt: null,
        durationMin: 0,
        reflectionKind: null,
        reflectionReason: null,
        reflectionText: null,
        autoSkipped: false,
        logged: false,
      },
    });

    reopenTaskWithUndo('t-skip-2', task);
    await undoLast();

    expect(runCalls[1]).toEqual({
      name: 'skipTask',
      input: {
        params: { id: 't-skip-2' },
        body: { reason: 'no_reason' },
      },
    });
  });

  it('shows the toast without an Undo action when no snapshot data is available', () => {
    reopenTaskWithUndo('t-unknown');

    expect(runCalls[0]?.name).toBe('reopenTask');
    expect(useUndo.getState().entries).toHaveLength(0);
    const toast = useToasts.getState().toasts[0];
    expect(toast).toBeTruthy();
    expect(toast?.actions).toBeUndefined();
  });
});
