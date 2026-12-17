// CompletionPopover logic: defaults (late prefill, timer/scheduled start),
// reflection visibility per threshold, Enter = Done, Esc confirm.
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MeResponse, TaskDTO, TimeEntryDTO } from '@prime/contracts';
import { DEFAULT_SETTINGS } from '@prime/contracts';
import { reflectionKindFor } from '@prime/core/domain';
import { computeCompletionDefaults } from './useCompletionForm.ts';
import { CompletionBody } from './CompletionBody.tsx';

vi.mock('../../api/actions.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/actions.ts')>();
  const calls: Array<{ name: string; input: unknown }> = [];
  return {
    ...actual,
    getActionCalls: () => calls,
    clearActionCalls: () => {
      calls.length = 0;
    },
    useMutationAction: (name: string) => ({
      run: (input: unknown) => calls.push({ name, input }),
      isPending: false,
    }),
    useAction: (handle: { name: string }) => ({
      run: (input: unknown) => calls.push({ name: handle.name, input }),
      isPending: false,
    }),
  };
});
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? key.replace(/\{\{(\w+)\}\}/g, (_, k) => String(opts[k] ?? '')): key,
  }),
}));

type ActionApi = {
  getActionCalls: () => Array<{ name: string; input: unknown }>;
  clearActionCalls: () => void;
};
async function actionApi(): Promise<ActionApi> {
  return (await import('../../api/actions.ts')) as unknown as ActionApi;
}

afterEach(cleanup);

// ---- pure defaults ----

const MIN = 60000;
const TASK_ID = '00000000-0000-7000-0000-000000000001';

function task(over: Partial<TaskDTO>): TaskDTO {
  return {
    id: TASK_ID,
    spaceId: 'sp-exam',
    projectId: null,
    title: 'Revise thermodynamics formulas',
    notesMd: '',
    templateValues: {},
    estimateMin: 60,
    startAt: null,
    endAt: null,
    deadlineAt: null,
    deadlineAllDay: false,
    priority: 3,
    status: 'scheduled',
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
    updatedAt: 0,
    ...over,
  };
}

function entry(startAt: number): TimeEntryDTO {
  return { id: 'te-1', taskId: TASK_ID, startAt, endAt: null, source: 'timer', createdAt: 0, updatedAt: 0, version: 1 };
}

describe('computeCompletionDefaults', () => {
  const s = { latePrefillMin: 360, reflectionThreshold: 0.25 };

  it('defaults finished to now, started to first timer entry', () => {
    const now = 100 * MIN;
    const t = task({ startAt: 20 * MIN, endAt: 80 * MIN });
    const d = computeCompletionDefaults(t, [entry(21 * MIN)], now, s);
    expect(d.finishedAt).toBe(now);
    expect(d.startedAt).toBe(21 * MIN);
    expect(d.finishedMode).toBe('now');
  });

  it('late-prefills finished to the scheduled end beyond the threshold', () => {
    const now = 500 * MIN; // far past endAt (80m)
    const t = task({ startAt: 20 * MIN, endAt: 80 * MIN });
    const d = computeCompletionDefaults(t, [], now, s);
    expect(d.finishedAt).toBe(80 * MIN);
    expect(d.finishedMode).toBe('sched');
  });

  it('starts at the scheduled start when no timer entry exists', () => {
    const t = task({ startAt: 20 * MIN, endAt: 80 * MIN });
    const d = computeCompletionDefaults(t, [], 100 * MIN, s);
    expect(d.startedAt).toBe(20 * MIN);
    expect(d.duration).toBe(80); // elapsed from scheduled start to now
  });

  it('unscheduled: started = finished - estimate', () => {
    const t = task({ startAt: null, endAt: null, estimateMin: 45 });
    const d = computeCompletionDefaults(t, [], 100 * MIN, s);
    expect(d.startedAt).toBe(100 * MIN - 45 * MIN);
    expect(d.duration).toBe(45);
  });
});

describe('reflection visibility per threshold', () => {
  const s = { latePrefillMin: 360, reflectionThreshold: 0.25 };

  it('null within ±25%', () => {
    expect(reflectionKindFor(70, 60, s)).toBeNull();
  });
  it('early under threshold', () => {
    expect(reflectionKindFor(40, 60, s)).toBe('early');
  });
  it('late over threshold', () => {
    expect(reflectionKindFor(90, 60, s)).toBe('late');
  });
});

// ---- component behavior (Enter = Done, Esc confirm) ----

function renderBody(t: TaskDTO) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  const me: MeResponse = {
    user: {
      id: 'usr',
      email: 'a@b.c',
      name: 'A',
      role: 'user',
      status: 'active',
      avatarColor: 'indigo',
      createdAt: 0,
      lastActiveAt: 0,
    },
    settings: { ...DEFAULT_SETTINGS, timezone: 'UTC' },
  };
  queryClient.setQueryData(['me'], me);
  queryClient.setQueryData(['spaces'], []);

  const onClose = vi.fn();

  render(
    <QueryClientProvider client={queryClient}>
      <CompletionBody task={t} timeEntries={[]} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose };
}

describe('CompletionBody interactions', () => {
  it('Enter in notes runs the complete action with the typed note', async () => {
    const api = await actionApi();
    api.clearActionCalls();
    const user = userEvent.setup();
    renderBody(task({}));
    const notes = screen.getByPlaceholderText('notesPlaceholder');
    await user.type(notes, 'finished it{Enter}');
    const call = api.getActionCalls().find((c) => c.name === 'completeTask');
    expect(call).toBeTruthy();
    const body = (call?.input as { body: { notesMd?: string } }).body;
    expect(body.notesMd).toBe('finished it');
  });

  it('Esc with typed notes shows the discard confirm, Discard closes', async () => {
    const user = userEvent.setup();
    const { onClose } = renderBody(task({}));
    const notes = screen.getByPlaceholderText('notesPlaceholder');
    await user.type(notes, 'did stuff');
    await user.keyboard('{Escape}');
    expect(screen.getByText('discardNote')).toBeTruthy();
    await user.click(screen.getByText('discard'));
    expect(onClose).toHaveBeenCalled();
  });

  it('Keep editing keeps the popover open', async () => {
    const user = userEvent.setup();
    const { onClose } = renderBody(task({}));
    const notes = screen.getByPlaceholderText('notesPlaceholder');
    await user.type(notes, 'x');
    await user.keyboard('{Escape}');
    await user.click(screen.getByText('keepEditing'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Esc without typed notes closes directly', async () => {
    const user = userEvent.setup();
    const { onClose } = renderBody(task({}));
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });
});
