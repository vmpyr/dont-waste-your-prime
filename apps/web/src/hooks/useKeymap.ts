// tinykeys bindings with scopes. Ignored when focus is in an input
// (except Esc / $mod+K / $mod+Enter). Re-binds when the registry or scope changes.
import { useEffect } from 'react';
import { tinykeys } from 'tinykeys';
import { getCommands, type CommandScope } from '../app/commands.ts';
import { useUi } from '../state/ui.ts';

const INPUT_SELECTOR = 'input, textarea, [contenteditable="true"]';

function isEditableTarget(event: KeyboardEvent): boolean {
  return event.target instanceof Element && event.target.matches(INPUT_SELECTOR);
}

function isGlobalException(event: KeyboardEvent): boolean {
  if (event.key === 'Escape') return true;
  const mod = event.ctrlKey || event.metaKey;
  if (mod && event.key.toLowerCase() === 'k') return true;
  if (mod && event.key === 'Enter') return true;
  return false;
}

function bindingsFor(scopes: CommandScope[]): Record<string, (e: KeyboardEvent) => void> {
  const map: Record<string, (e: KeyboardEvent) => void> = {};
  for (const command of getCommands()) {
    if (!command.shortcut) continue;
    if (command.scope !== 'global' && !scopes.includes(command.scope)) continue;
    // Bind every command regardless of `enabled` — a command's availability can
    // change after this effect runs (e.g. the 1–9 space toggles before the
    // spaces query loads), so the predicate is checked when the key fires.
    map[command.shortcut] = () => {
      if (command.enabled && !command.enabled()) return;
      command.handler();
    };
  }
  map.Escape = () => {
    const ui = useUi.getState();
    if (ui.paletteOpen) ui.setPaletteOpen(false);
    else if (ui.quickAddOpen) ui.setQuickAddOpen(false);
    else if (ui.drawer) ui.closeDrawer();
  };
  return map;
}

export function useKeymap(scopes: CommandScope[] = ['global']): void {
  useEffect(() => {
    const map = bindingsFor(scopes);
    return tinykeys(window, map, {
      event: 'keydown',
      ignore: (event) => isEditableTarget(event) && !isGlobalException(event),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopes.join(',')]);
}