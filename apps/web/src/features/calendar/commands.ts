// Calendar-scope commands for selection actions (e/Delete/Enter).
// The view-switch keys (d/w/m/a, t, n, [, \, b) are global, and completion
// (c / Shift+c / x) is registered by the completion feature — both are
// dispatched by the global keymap. These are dispatched by the grid/document
// key handlers (see grid/TimeGrid.tsx).
import { registerCommand } from '../../app/commands.ts';
import { getCalendarKeyActions } from './keys.ts';

registerCommand({
  id: 'calendar.moveTo',
  labelKey: 'commands.moveTo',
  shortcut: 'e',
  group: 'edit',
  scope: 'calendar',
  handler: () => getCalendarKeyActions().moveTo(),
});

registerCommand({
  id: 'calendar.delete',
  labelKey: 'commands.delete',
  shortcut: 'delete',
  group: 'edit',
  scope: 'calendar',
  handler: () => getCalendarKeyActions().del(),
});

registerCommand({
  id: 'calendar.open',
  labelKey: 'context.open',
  shortcut: 'enter',
  group: 'edit',
  scope: 'calendar',
  handler: () => getCalendarKeyActions().openSelected(),
});
