// Single command registry: feeds the keymap, command palette,
// context-menu kbd hints, tooltips and the Shortcuts sheet.
import { create } from 'zustand';
import { patchSettings, type UserSettings } from '@prime/contracts';
import { cycleTheme } from './theme.ts';
import { useUi } from '../state/ui.ts';
import { undoLast } from '../state/undo.ts';
import { api } from '../api/client.ts';
import { queryClient } from './queryClient.ts';
import { queryKeys } from '../api/queryKeys.ts';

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
let changeView: ((view: string) => void) | null = null;

/** Injected by the router so commands stay decoupled from routing internals. */
export function registerNavigation(nav: NavigateFn): void {
  navigate = nav;
}
export function registerCalendarNav(today: () => void, shift: (dir: -1 | 1) => void): void {
  toToday = today;
  shiftView = shift;
}
/** View switcher that keeps the current date (injected by AppShell). */
export function registerViewNav(view: (v: string) => void): void {
  changeView = view;
}

/**
 * Bumped on every registerCommand. Features can register commands lazily (the
 * calendar chunk adds e/Enter/Delete after the shells mounted), so surfaces
 * that mirror the registry (palette, Shortcuts sheet) subscribe to re-render.
 */
export const useRegistryVersion = create<{ version: number }>(() => ({ version: 0 }));

const registry: Command[] = [];

export function registerCommand(command: Command): void {
  // Replace by id so re-registration (HMR, StrictMode double-imports) is idempotent.
  const index = registry.findIndex((c) => c.id === command.id);
  if (index >= 0) registry[index] = command;
  else registry.push(command);
  useRegistryVersion.setState((s) => ({ version: s.version + 1 }));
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
    handler: () => changeView && changeView(view),
  });
}

registerCommand({
  id: 'view.night',
  labelKey: 'commands.view.night',
  shortcut: '\\',
  group: 'view',
  scope: 'global',
  handler: () => {
    const nightRender = queryClient.getQueryData<UserSettings>(queryKeys.settings())?.nightRender;
    useUi.getState().toggleNight(nightRender === 'expanded');
  },
});

registerCommand({
  id: 'overlay.break',
  labelKey: 'commands.overlay.break',
  shortcut: 'b',
  group: 'view',
  scope: 'global',
  handler: () => {
    // Learned-break overlay is a persisted setting; toggle it like the
    // settings pages do (optimistic cache write, server PATCH in the bg).
    const current = queryClient.getQueryData<UserSettings>(queryKeys.settings());
    if (!current) return;
    const next = { ...current, breakOverlay: !current.breakOverlay };
    queryClient.setQueryData(queryKeys.settings(), next);
    void api(patchSettings, { body: { breakOverlay: next.breakOverlay } })
      .then(({ data }) => queryClient.setQueryData(queryKeys.settings(), data))
      .catch(() => queryClient.invalidateQueries({ queryKey: queryKeys.settings() }));
  },
});

registerCommand({
  id: 'shortcuts.sheet',
  labelKey: 'commands.shortcuts.sheet',
  // Tinykeys only matches bare `?` when Shift is optional — real keyboards
  // produce it with Shift held.
  shortcut: '[Shift]+?',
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