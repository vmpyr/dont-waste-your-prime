// UnscheduledPanel offline reload: when cached tasks exist, a failed
// background refetch must NOT swap the cached list for an error banner.
import 'fake-indexeddb/auto';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TaskDTO } from '@prime/contracts';
import { DEFAULT_SETTINGS } from '@prime/contracts';
import { UnscheduledPanel } from './UnscheduledPanel.tsx';

const mocks = vi.hoisted(() => ({
  unscheduled: { data: null as TaskDTO[] | null, isLoading: false, isError: false, refetch: vi.fn() },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? key.replace(/\{\{(\w+)\}\}/g, (_, k) => String(opts[k] ?? '')) : key,
  }),
}));

vi.mock('../../hooks/useNow.ts', () => ({
  useNow: () => 2_000_000_000_000,
}));

const space = {
  id: 'sp-exam',
  kind: 'goal',
  name: 'Exam',
  color: 'indigo',
  icon: 'target',
  visible: true,
  archivedAt: null,
  sortOrder: 0,
  weeklyTargetMin: null,
  defaultReminders: [],
  icsToken: null,
  projects: [],
  createdAt: 0,
  updatedAt: 0,
  version: 1,
};

vi.mock('../../hooks/useQueries.ts', () => ({
  useSettings: () => ({ data: { ...DEFAULT_SETTINGS } }),
  useSpaces: () => ({ data: [space] }),
}));

vi.mock('./useQueries.ts', () => ({
  useRoutines: () => ({ data: undefined }),
  useUnscheduledTasks: () => mocks.unscheduled,
}));

const task = (id: string): TaskDTO =>
  ({
    id,
    spaceId: 'sp-exam',
    projectId: null,
    title: `Read chem notes ${id}`,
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
    updatedAt: 1_000_000,
  }) as TaskDTO;

function renderPanel(): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <UnscheduledPanel scrollRef={{ current: null }} />
    </QueryClientProvider>,
  );
}

afterEach(cleanup);

describe('UnscheduledPanel offline reload', () => {
  it('renders cached tasks even when a background refetch errored (isError && data)', () => {
    mocks.unscheduled.data = [task('t-1'), task('t-2')];
    mocks.unscheduled.isError = true;

    renderPanel();

    // Cached rows are shown, not replaced by the error banner.
    expect(screen.getByText('Read chem notes t-1')).toBeTruthy();
    expect(screen.getByText('Read chem notes t-2')).toBeTruthy();
    expect(screen.queryByText('error')).toBeNull();
  });

  it('shows the error banner when there is no cached data', () => {
    mocks.unscheduled.data = null;
    mocks.unscheduled.isError = true;

    renderPanel();

    expect(screen.getByText('error')).toBeTruthy();
  });
});