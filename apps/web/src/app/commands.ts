// Single command registry: feeds the keymap, command palette,
// context-menu kbd hints, tooltips and the Shortcuts sheet.
import { cycleTheme } from './theme.ts';
import { useUi } from '../state/ui.ts';
import { undoLast } from '../state/undo.ts';

export type CommandScope = 'global' | 'calendar' | 'drawer' | 'popover' | 'palette';

export interface Command {
  id: string;
  /** i18n key `commands.<id>` (namespace common). */
  labelKey: string;
  shortcut?: string;
  group: string;
  scope: CommandScope;
  handler: () => void;
  enabled?: () => boolean;
}

type NavigateFn = (to: string) => void;

let navigate: NavigateFn = () => {};
let toToday: (() => void) | null = null;
let shiftView: ((dir: -1 | 1) => void) | null = null;

/** Injected by the router so commands stay decoupled from routing internals. */
export function registerNavigation(nav: NavigateFn): void {
  navigate = nav;
}
export function registerCalendarNav(today: () => void, shift: (dir: -1 | 1) => void): void {
  toToday = today;
  shiftView = shift;
}

const registry: Command[] = [];

export function registerCommand(command: Command): void {
  // Replace by id so re-registration (HMR, StrictMode double-imports) is idempotent.
  const index = registry.findIndex((c) => c.id === command.id);
  if (index >= 0) registry[index] = command;
  else registry.push(command);
}

export function getCommands(): Command[] {
  return [...registry];
}

export function getCommand(id: string): Command | undefined {
  return registry.find((c) => c.id === id);
}

export function commandByShortcut(shortcut: string): Command | undefined {
  return registry.find((c) => c.shortcut === shortcut);
}

// ---- Global commands (navigation + view + app-wide toggles) ----

registerCommand({
  id: 'toggle.sidebar',
  labelKey: 'commands.toggle.sidebar',
  shortcut: '[',
  group: 'nav',
  scope: 'global',
  handler: () => useUi.getState().toggleSidebar(),
});

registerCommand({
  id: 'nav.calendar',
  labelKey: 'commands.nav.calendar',
  shortcut: 'g c',
  group: 'nav',
  scope: 'global',
  handler: () => navigate('/calendar'),
});

registerCommand({
  id: 'nav.today',
  labelKey: 'commands.nav.today',
  shortcut: 't',
  group: 'nav',
  scope: 'global',
  handler: () => {
    if (toToday) toToday();
    else navigate('/calendar');
  },
});

registerCommand({
  id: 'nav.prev',
  labelKey: 'commands.nav.prev',
  shortcut: 'arrowleft',
  group: 'nav',
  scope: 'global',
  handler: () => shiftView && shiftView(-1),
});

registerCommand({
  id: 'nav.next',
  labelKey: 'commands.nav.next',
  shortcut: 'arrowright',
  group: 'nav',
  scope: 'global',
  handler: () => shiftView && shiftView(1),
});

const viewShortcuts = { day: 'd', week: 'w', month: 'm', agenda: 'a' } as const;
for (const view of Object.keys(viewShortcuts) as Array<keyof typeof viewShortcuts>) {
  registerCommand({
    id: `view.${view}`,
    labelKey: `commands.view.${view}`,
    shortcut: viewShortcuts[view],
    group: 'nav',
    scope: 'global',
    handler: () => navigate(`/calendar?view=${view}`),
  });
}

registerCommand({
  id: 'view.night',
  labelKey: 'commands.view.night',
  shortcut: '\\',
  group: 'view',
  scope: 'global',
  handler: () => useUi.getState().toggleNight(),
});

registerCommand({
  id: 'overlay.break',
  labelKey: 'commands.overlay.break',
  shortcut: 'b',
  group: 'view',
  scope: 'global',
  handler: () => useUi.getState().setOverlayOn(!useUi.getState().overlayOn),
});

registerCommand({
  id: 'shortcuts.sheet',
  labelKey: 'commands.shortcuts.sheet',
  shortcut: '?',
  group: 'help',
  scope: 'global',
  handler: () => {
    /* Renders the Shortcuts sheet from the registry. */
  },
});

registerCommand({
  id: 'palette.open',
  labelKey: 'commands.palette.open',
  shortcut: '$mod+k',
  group: 'nav',
  scope: 'global',
  handler: () => useUi.getState().setPaletteOpen(true),
});

registerCommand({
  id: 'quickadd.open',
  labelKey: 'commands.quickadd.open',
  shortcut: 'n',
  group: 'create',
  scope: 'global',
  handler: () => useUi.getState().setQuickAddOpen(true),
});

registerCommand({
  id: 'edit.undo',
  labelKey: 'commands.edit.undo',
  shortcut: '$mod+z',
  group: 'edit',
  scope: 'global',
  handler: () => void undoLast(),
});

registerCommand({
  id: 'theme.cycle',
  labelKey: 'commands.theme.cycle',
  shortcut: '$mod+Shift+t',
  group: 'prefs',
  scope: 'global',
  handler: () => cycleTheme(),
});