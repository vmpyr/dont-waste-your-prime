// Space visibility toggle: the optimistic patch flips the spaces cache before
// the server responds, and the eye button drives that action from the tree.
import 'fake-indexeddb/auto';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SpaceDTO, UserSettings } from '@prime/contracts';
import { DEFAULT_SETTINGS } from '@prime/contracts';
import { getAction } from '../../api/actions.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import { weekStartOf } from './backlog.ts';
import '../../i18n/index.ts';
import './actions.ts';
import { SpacesTree } from './SpacesTree.tsx';

function makeSpace(over: Partial<SpaceDTO> & Pick<SpaceDTO, 'id' | 'kind' | 'name' | 'color' | 'icon'>): SpaceDTO {
  return {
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
    ...over,
  } as SpaceDTO;
}

const EXAM: SpaceDTO = makeSpace({
  id: 'sp-exam',
  kind: 'goal',
  name: 'Competitive Exam',
  color: 'indigo',
  icon: 'target',
  sortOrder: 0,
  weeklyTargetMin: 1200,
  projects: [
    {
      id: 'pr-math',
      spaceId: 'sp-exam',
      name: 'Math',
      color: 'orange',
      visible: true,
      archivedAt: null,
      sortOrder: 0,
      weeklyTargetMin: null,
      defaultReminders: [],
      createdAt: 0,
      updatedAt: 0,
      version: 1,
    },
  ],
});

function setupClient(): QueryClient {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
  });
  const settings = { ...DEFAULT_SETTINGS, timezone: 'Europe/Berlin' } as UserSettings;
  client.setQueryData(queryKeys.spaces(), [EXAM]);
  client.setQueryData(queryKeys.settings(), settings);
  const today = Temporal.Now.zonedDateTimeISO('Europe/Berlin').toPlainDate().toString();
  const week = weekStartOf(today, settings.weekStart ?? 1);
  client.setQueryData(queryKeys.targets(week), {
    week,
    spaces: [{ spaceId: 'sp-exam', done: 570, planned: 1020, target: 1200, projects: [] }],
  });
  return client;
}

beforeEach(() => {
  // Keep the outbox from auto-flushing to the network during the test.
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
});

afterEach(cleanup);

describe('toggleSpaceVisibility optimistic update', () => {
  it('flips visible in the spaces cache immediately', () => {
    const client = setupClient();
    const action = getAction('toggleSpaceVisibility');
    expect(action).toBeDefined();

    action?.optimistic?.(client, { params: { id: 'sp-exam' }, body: { visible: false } });
    expect(client.getQueryData<SpaceDTO[]>(queryKeys.spaces())?.[0]?.visible).toBe(false);
    expect(client.getQueryData<SpaceDTO[]>(queryKeys.spaces())?.[0]?.version).toBe(2);
  });

  it('eye button in the tree toggles a space via the action', async () => {
    const client = setupClient();
    render(
      <QueryClientProvider client={client}>
        <SpacesTree />
      </QueryClientProvider>,
    );

    const hide = (await screen.findAllByLabelText('Hide'))[0] as HTMLElement;
    await userEvent.click(hide);

    expect(client.getQueryData<SpaceDTO[]>(queryKeys.spaces())?.[0]?.visible).toBe(false);
  });
});

describe('space rows without projects', () => {
  function setupFor(spaces: SpaceDTO[], targets: unknown): QueryClient {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
    });
    const settings = { ...DEFAULT_SETTINGS, timezone: 'Europe/Berlin' } as UserSettings;
    client.setQueryData(queryKeys.spaces(), spaces);
    client.setQueryData(queryKeys.settings(), settings);
    const today = Temporal.Now.zonedDateTimeISO('Europe/Berlin').toPlainDate().toString();
    const week = weekStartOf(today, settings.weekStart ?? 1);
    client.setQueryData(queryKeys.targets(week), targets);
    return client;
  }

  it('a calendar space with a null target renders no progress text', async () => {
    const client = setupFor(
      [makeSpace({ id: 'sp-cal', kind: 'calendar', name: 'Birthdays', color: 'red', icon: 'cake' })],
      { week: '2026-12-14', spaces: [{ spaceId: 'sp-cal', done: 0, planned: 0, target: null, projects: [] }] },
    );
    render(
      <QueryClientProvider client={client}>
        <SpacesTree />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Birthdays')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('a space without projects still shows the More menu', async () => {
    const client = setupFor(
      [makeSpace({ id: 'sp-goal', kind: 'goal', name: 'Guitar', color: 'indigo', icon: 'target', weeklyTargetMin: 240 })],
      { week: '2026-12-14', spaces: [{ spaceId: 'sp-goal', done: 30, planned: 120, target: 240, projects: [] }] },
    );
    render(
      <QueryClientProvider client={client}>
        <SpacesTree />
      </QueryClientProvider>,
    );
    expect(await screen.findByLabelText('More')).toBeTruthy();
  });

  it('a goal space with a target renders progress', async () => {
    const client = setupFor(
      [makeSpace({ id: 'sp-goal', kind: 'goal', name: 'Guitar', color: 'indigo', icon: 'target', weeklyTargetMin: 240 })],
      { week: '2026-12-14', spaces: [{ spaceId: 'sp-goal', done: 30, planned: 120, target: 240, projects: [] }] },
    );
    render(
      <QueryClientProvider client={client}>
        <SpacesTree />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('img', { name: 'Done 30m · Planned 2h · Target 4h' })).toBeTruthy();
  });
});
