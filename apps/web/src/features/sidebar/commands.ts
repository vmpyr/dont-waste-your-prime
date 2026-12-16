// Sidebar commands: `1–9` toggles the Nth non-archived space's visibility;
// the three tab switches have no shortcut and appear in the command palette.
import { registerCommand } from '../../app/commands.ts';
import { queryClient } from '../../app/queryClient.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import type { SpaceDTO } from '@prime/contracts';
import { useUi } from '../../state/ui.ts';
import { toggleSpaceVisibilityById } from './actions.ts';

function nonArchivedSpaces(): SpaceDTO[] {
  return (queryClient.getQueryData<SpaceDTO[]>(queryKeys.spaces()) ?? []).filter((s) => s.archivedAt == null);
}

for (let n = 1; n <= 9; n++) {
  registerCommand({
    id: `space.toggle.${n}`,
    labelKey: 'sidebar:command.spaceToggle',
    shortcut: String(n),
    group: 'view',
    scope: 'global',
    enabled: () => nonArchivedSpaces()[n - 1] != null,
    handler: () => {
      const space = nonArchivedSpaces()[n - 1];
      if (space) toggleSpaceVisibilityById(space.id);
    },
  });
}

const TABS = ['unscheduled', 'upcoming', 'overdue'] as const;
for (const tab of TABS) {
  registerCommand({
    id: `sidebar.tab.${tab}`,
    labelKey: `sidebar:command.tab.${tab}`,
    group: 'nav',
    scope: 'global',
    handler: () => useUi.getState().setSidebarTab(tab),
  });
}
