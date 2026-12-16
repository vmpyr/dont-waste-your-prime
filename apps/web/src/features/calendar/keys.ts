// Calendar-scope command actions wired by CalendarScreen on mount.
// Registered as 'calendar' scope: the keymap shows them and context menus read
// their shortcuts; actual dispatch happens via the grid/document key handlers.
export interface CalendarKeyActions {
  moveTo: () => void;
  del: () => void;
  openSelected: () => void;
}

const noop = () => {};

let current: CalendarKeyActions = { moveTo: noop, del: noop, openSelected: noop };

export function setCalendarKeyActions(actions: CalendarKeyActions): void {
  current = actions;
}

export function getCalendarKeyActions(): CalendarKeyActions {
  return current;
}
