// `1–9` command mapping: each digit toggles the Nth non-archived space's
// visibility (sidebar order), and commands disable when that space is absent.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { SpaceDTO } from '@prime/contracts';
import { getCommands } from '../../app/commands.ts';
import { queryClient } from '../../app/queryClient.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import './actions.ts';
import './commands.ts';

function makeSpace(id: string, sortOrder: number, over: Partial<SpaceDTO> = {}): SpaceDTO {
  return {
    id,
    kind: 'calendar',
    name: id,
    color: 'blue',
    icon: 'home',
    visible: true,
    archivedAt: null,
    sortOrder,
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

beforeEach(() => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
  queryClient.setQueryData(queryKeys.spaces(), [
    makeSpace('sp-1', 0),
    makeSpace('sp-2', 1),
    makeSpace('sp-archived', 2, { archivedAt: 5 }),
  ]);
});

describe('space.toggle command mapping', () => {
  it('binds shortcuts 1–9 with global scope', () => {
    const toggles = getCommands().filter((c) => c.id.startsWith('space.toggle.'));
    expect(toggles).toHaveLength(9);
    toggles.forEach((cmd, i) => {
      expect(cmd.shortcut).toBe(String(i + 1));
      expect(cmd.scope).toBe('global');
    });
  });

  it('enables only for existing non-archived spaces', () => {
    const toggle = (n: number) => getCommands().find((c) => c.id === `space.toggle.${n}`);
    expect(toggle(1)?.enabled?.()).toBe(true);
    expect(toggle(2)?.enabled?.()).toBe(true);
    expect(toggle(3)?.enabled?.()).toBe(false); // only 2 non-archived
    expect(toggle(9)?.enabled?.()).toBe(false);
  });

  it('handler toggles the Nth space optimistically', () => {
    const toggle2 = getCommands().find((c) => c.id === 'space.toggle.2');
    expect(toggle2).toBeDefined();
    toggle2?.handler();
    expect(queryClient.getQueryData<SpaceDTO[]>(queryKeys.spaces())?.find((s) => s.id === 'sp-2')?.visible).toBe(false);
  });
});
