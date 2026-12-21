// Weekly target toggle UX in SpaceModal and ProjectModal: off by default
// (no target), disabled stepper while off, enabled when toggled on.
import 'fake-indexeddb/auto';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpaceDTO } from '@prime/contracts';
import '../../i18n/index.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import { useDrawerFeature } from './state.ts';
import { SpaceModal } from './SpaceModal.tsx';
import { ProjectModal } from './ProjectModal.tsx';

const mocks = vi.hoisted(() => {
  interface Call {
    name: string;
    input: unknown;
  }
  const calls: Call[] = [];
  return {
    calls,
    clear: () => {
      calls.length = 0;
    },
  };
});

vi.mock('../../api/actions.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/actions.ts')>();
  return {
    ...actual,
    getActionCalls: () => mocks.calls,
    clearActionCalls: mocks.clear,
    useAction: (handle: { name: string }) => ({
      run: (input: unknown) => {
        mocks.calls.push({ name: handle.name, input });
        return 'mutation-id';
      },
      isPending: false,
    }),
  };
});

interface ActionCall {
  name: string;
  input: { body?: Record<string, unknown>; params?: Record<string, unknown> };
}

function makeSpace(
  over: Partial<SpaceDTO> & Pick<SpaceDTO, 'id' | 'kind' | 'name' | 'color' | 'icon'>,
): SpaceDTO {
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

const GOAL = makeSpace({
  id: 'sp-goal',
  kind: 'goal',
  name: 'Guitar',
  color: 'indigo',
  icon: 'target',
  weeklyTargetMin: 1200,
  projects: [
    {
      id: 'pr-math',
      spaceId: 'sp-goal',
      name: 'Math',
      color: 'orange',
      visible: true,
      archivedAt: null,
      sortOrder: 0,
      weeklyTargetMin: 240,
      defaultReminders: [],
      createdAt: 0,
      updatedAt: 0,
      version: 1,
    },
  ],
});

function renderModals(spaces: SpaceDTO[]): void {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
  });
  client.setQueryData(queryKeys.spaces(), spaces);
  render(
    <QueryClientProvider client={client}>
      <SpaceModal />
      <ProjectModal />
    </QueryClientProvider>,
  );
}

function lastCall(name: string): ActionCall | undefined {
  return (mocks.calls as ActionCall[]).filter((c) => c.name === name).at(-1);
}

function targetRow(): HTMLElement {
  return document.querySelector('.dr-target') as HTMLElement;
}

function stepperInput(): HTMLInputElement {
  return document.querySelector('.dr-num input') as HTMLInputElement;
}

beforeEach(() => {
  mocks.calls.length = 0;
  useDrawerFeature.setState({ spaceModal: null, projectModal: null });
});

afterEach(() => {
  cleanup();
  useDrawerFeature.setState({ spaceModal: null, projectModal: null });
});

describe('SpaceModal weekly target toggle', () => {
  it('goal creation defaults to no target and saves null', async () => {
    useDrawerFeature.getState().openSpaceModal({ spaceId: 'new' });
    renderModals([]);
    await userEvent.click(screen.getByRole('button', { name: 'Goal' }));

    const toggle = screen.getByRole('checkbox', { name: 'Weekly target' }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(targetRow().classList.contains('is-disabled')).toBe(true);
    expect(stepperInput().disabled).toBe(true);
    expect(screen.getByText('No target')).toBeTruthy();

    await userEvent.type(screen.getByPlaceholderText('Space name'), 'Fitness');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    const call = lastCall('createSpace');
    expect(call?.input.body?.kind).toBe('goal');
    expect(call?.input.body?.weeklyTargetMin).toBeNull();
  });

  it('toggling the target on enables the stepper and saves hours', async () => {
    useDrawerFeature.getState().openSpaceModal({ spaceId: 'new' });
    renderModals([]);
    await userEvent.click(screen.getByRole('button', { name: 'Goal' }));

    const toggle = screen.getByRole('checkbox', { name: 'Weekly target' }) as HTMLInputElement;
    await userEvent.click(toggle);
    expect(toggle.checked).toBe(true);
    expect(targetRow().classList.contains('is-disabled')).toBe(false);
    expect(stepperInput().disabled).toBe(false);
    expect(stepperInput().value).toBe('10');

    await userEvent.type(screen.getByPlaceholderText('Space name'), 'Fitness');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(lastCall('createSpace')?.input.body?.weeklyTargetMin).toBe(600);
  });

  it('editing a goal with a target starts on and toggling off saves null', async () => {
    useDrawerFeature.getState().openSpaceModal({ spaceId: 'sp-goal' });
    renderModals([GOAL]);

    const toggle = screen.getByRole('checkbox', { name: 'Weekly target' }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    expect(targetRow().classList.contains('is-disabled')).toBe(false);
    expect(stepperInput().disabled).toBe(false);
    expect(stepperInput().value).toBe('20');

    await userEvent.click(toggle);
    expect(targetRow().classList.contains('is-disabled')).toBe(true);
    expect(stepperInput().disabled).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(lastCall('patchSpace')?.input.body?.weeklyTargetMin).toBeNull();
  });

  it('calendar type shows a disabled weekly target switch', () => {
    useDrawerFeature.getState().openSpaceModal({ spaceId: 'new' });
    renderModals([]);

    const toggle = screen.getByRole('checkbox', { name: 'Weekly target' }) as HTMLInputElement;
    expect(toggle.disabled).toBe(true);
    expect(toggle.checked).toBe(false);
    expect(screen.getByText("Calendars don't track targets")).toBeTruthy();
  });
});

describe('ProjectModal weekly target toggle', () => {
  it('project creation defaults to no target and toggling on saves hours', async () => {
    useDrawerFeature.getState().openProjectModal({ spaceId: 'sp-goal', projectId: 'new' });
    renderModals([GOAL]);

    const toggle = screen.getByRole('checkbox', { name: 'Weekly target' }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(targetRow().classList.contains('is-disabled')).toBe(true);
    expect(stepperInput().disabled).toBe(true);

    await userEvent.type(screen.getByPlaceholderText('Project name'), 'Theory');
    await userEvent.click(toggle);
    expect(targetRow().classList.contains('is-disabled')).toBe(false);
    expect(stepperInput().disabled).toBe(false);
    expect(stepperInput().value).toBe('5');

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    const call = lastCall('createProject');
    expect(call?.input.params?.id).toBe('sp-goal');
    expect(call?.input.body?.weeklyTargetMin).toBe(300);
  });

  it('editing a project with a target starts on and toggling off saves null', async () => {
    useDrawerFeature.getState().openProjectModal({ spaceId: 'sp-goal', projectId: 'pr-math' });
    renderModals([GOAL]);

    const toggle = screen.getByRole('checkbox', { name: 'Weekly target' }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    expect(targetRow().classList.contains('is-disabled')).toBe(false);
    expect(stepperInput().disabled).toBe(false);
    expect(stepperInput().value).toBe('4');

    await userEvent.click(toggle);
    expect(targetRow().classList.contains('is-disabled')).toBe(true);
    expect(stepperInput().disabled).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    const call = lastCall('patchProject');
    expect(call?.input.params?.id).toBe('pr-math');
    expect(call?.input.body?.weeklyTargetMin).toBeNull();
  });
});
