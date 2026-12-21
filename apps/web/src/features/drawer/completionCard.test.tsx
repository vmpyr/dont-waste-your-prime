// Tests: completion card logic: planned/duration deviation labels
// and the editable reflection chip set (early / late / both on tie).
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reflectionChipSet } from '@prime/core/domain';
import type { TaskDTO } from '@prime/contracts';
import { CompletionCard, completionDeviationLabel, plannedMinutes } from './CompletionCard.tsx';
import { statusLine } from './TaskDrawer.tsx';

vi.mock('../../api/actions.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/actions.ts')>();
  const calls: Array<{ name: string; input: unknown }> = [];
  return {
    ...actual,
    getActionCalls: () => calls,
    clearActionCalls: () => {
      calls.length = 0;
    },
    useAction: (handle: { name: string }) => ({
      run: (input: unknown) => calls.push({ name: handle.name, input }),
      isPending: false,
    }),
  };
});
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? key.replace(/\{\{(\w+)\}\}/g, (_, k) => String(opts[k] ?? '')) : key,
  }),
}));

const reopenMock = vi.hoisted(() => vi.fn());
vi.mock('../completion/reopen.ts', () => ({
  reopenTaskWithUndo: reopenMock,
}));

const baseTask = (p: Partial<TaskDTO> & Pick<TaskDTO, 'id'>): TaskDTO =>
  ({
    spaceId: 'sp-exam',
    projectId: null,
    title: 'Read organic chem notes',
    notesMd: '',
    templateValues: {},
    estimateMin: 60,
    startAt: 1_000_000,
    endAt: 1_000_000 + 3_600_000,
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
  }) as TaskDTO;

const t = (key: string) => key;

describe('completion card logic', () => {
  it('planned minutes = scheduled span when scheduled', () => {
    expect(plannedMinutes(baseTask({ id: 'a' }))).toBe(60);
  });

  it('planned minutes = estimate when unscheduled', () => {
    const task = baseTask({ id: 'b', startAt: null, endAt: null, estimateMin: 45 });
    expect(plannedMinutes(task)).toBe(45);
  });

  it('renders deviation when actual differs from planned', () => {
    const done = baseTask({
      id: 'c',
      completion: {
        startedAt: 1_000_000,
        finishedAt: 1_000_000 + 4_500_000,
        durationMin: 75,
        reflectionKind: 'late',
        reflectionReason: 'underestimated',
        reflectionText: '',
        autoSkipped: false,
        logged: true,
      },
    });
    // 75m vs 60m planned → +25%
    expect(completionDeviationLabel(done)).toContain('+25%');
    expect(statusLine(done, 'UTC', t)).toContain('1h 15m (+25%)');
  });

  it('no deviation when actual equals planned', () => {
    const onTime = baseTask({
      id: 'd',
      completion: {
        startedAt: 1_000_000,
        finishedAt: 1_000_000 + 3_600_000,
        durationMin: 60,
        reflectionKind: null,
        reflectionReason: null,
        reflectionText: '',
        autoSkipped: false,
        logged: true,
      },
    });
    expect(completionDeviationLabel(onTime)).toBe('');
  });
});

describe('reflection chip set (editable any time)', () => {
  it('early set when duration < planned', () => {
    const set = reflectionChipSet(45, 60);
    expect(set.kind).toBe('early');
    expect(set.reasons).toEqual(['productive', 'overestimated', 'cut_short']);
  });

  it('late set when duration > planned', () => {
    const set = reflectionChipSet(75, 60);
    expect(set.kind).toBe('late');
    expect(set.reasons).toEqual(['underestimated', 'distracted', 'scope_grew']);
  });

  it('both sets when duration equals planned', () => {
    const set = reflectionChipSet(60, 60);
    expect(set.kind).toBe('both');
    expect(set.reasons).toHaveLength(6);
  });
});

afterEach(cleanup);

describe('completion card undo/reopen button', () => {
  it('renders the undo button when actual equals planned (deviation === 0)', async () => {
    reopenMock.mockClear();
    const onTime = baseTask({
      id: 'u1',
      completion: {
        startedAt: 1_000_000,
        finishedAt: 1_000_000 + 3_600_000,
        durationMin: 60,
        reflectionKind: null,
        reflectionReason: null,
        reflectionText: '',
        autoSkipped: false,
        logged: true,
      },
    });
    render(<CompletionCard task={onTime} tz="UTC" now={1_000_000} />);

    const undo = screen.getByText('completion.undoCompletion');
    expect(undo).toBeTruthy();

    await userEvent.click(undo);
    expect(reopenMock).toHaveBeenCalledWith('u1', expect.objectContaining({ id: 'u1' }));
  });

  it('renders the undo button for skipped tasks and reopening calls reopenTaskWithUndo', async () => {
    reopenMock.mockClear();
    const skipped = baseTask({
      id: 'u2',
      status: 'skipped',
      completion: {
        startedAt: 1_000_000,
        finishedAt: 1_000_000 + 3_600_000,
        durationMin: 60,
        reflectionKind: null,
        reflectionReason: 'no_time',
        reflectionText: '',
        autoSkipped: false,
        logged: true,
      },
    });
    render(<CompletionCard task={skipped} tz="UTC" now={1_000_000} />);

    const undo = screen.getByText('completion.undoCompletion');
    expect(undo).toBeTruthy();

    await userEvent.click(undo);
    expect(reopenMock).toHaveBeenCalledWith('u2', expect.objectContaining({ id: 'u2', status: 'skipped' }));
  });
});
