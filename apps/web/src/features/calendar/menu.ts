// Context menu on calendar blocks: Open · (Complete · Skip · Start timer ·
// Suggest) · Move to… · (Duplicate) · Delete, with kbd hints from the registry.
// Task-only actions are filtered out for event blocks.
import { create } from 'zustand';
import type { TaskStatus } from '@prime/contracts';
import { getCommand } from '../../app/commands.ts';
import type { MenuItem } from '../../ui/index.ts';

export interface MenuItemInfo {
  type: 'task' | 'event';
  id: string;
  title: string;
  status?: TaskStatus;
  startAt?: number;
  endAt?: number;
  eventId?: string;
  occurrenceKey?: string | null;
  recurring?: boolean;
  routineId?: string | null;
  anchorEl?: HTMLElement | null;
}

export interface BlockActions {
  open: () => void;
  complete: () => void;
  skip: () => void;
  startTimer: () => void;
  suggest: () => void;
  moveTo: () => void;
  duplicate: () => void;
  del: () => void;
}

interface MenuState {
  menu: { x: number; y: number; item: MenuItemInfo } | null;
  open: (x: number, y: number, item: MenuItemInfo) => void;
  close: () => void;
}

export const useCalendarMenu = create<MenuState>((set) => ({
  menu: null,
  open: (x, y, item) => set({ menu: { x, y, item } }),
  close: () => set({ menu: null }),
}));

/** Menu items for a block, in order with kbd hints. Task-only actions are
 *  dropped for events (Complete, Skip, Start timer, Duplicate). */
export function blockMenuItems(
  target: MenuItemInfo,
  actions: BlockActions,
  t: (key: string) => string,
): MenuItem[] {
  const isTask = target.type === 'task';
  const locked = isTask && (target.status === 'done' || target.status === 'skipped');
  const items: MenuItem[] = [
    { id: 'open', icon: 'external-link', label: t('context.open'), onSelect: actions.open },
  ];
  if (isTask && !locked) {
    items.push(
      { id: 'complete', icon: 'check', label: t('context.complete'), onSelect: actions.complete },
      { id: 'skip', icon: 'skip-forward', label: t('context.skip'), onSelect: actions.skip },
      { id: 'timer', icon: 'timer', label: t('context.startTimer'), onSelect: actions.startTimer },
    );
  }
  if (!locked) {
    items.push({ id: 'suggest', icon: 'sparkles', label: t('context.suggest'), onSelect: actions.suggest });
    items.push({
      id: 'moveTo',
      icon: 'edit',
      label: t('context.moveTo'),
      shortcut: getCommand('calendar.moveTo')?.shortcut,
      onSelect: actions.moveTo,
    });
  }
  if (isTask) {
    items.push({ id: 'duplicate', icon: 'copy', label: t('context.duplicate'), onSelect: actions.duplicate });
  }
  items.push({
    id: 'delete',
    icon: 'trash',
    label: t('context.delete'),
    danger: true,
    onSelect: actions.del,
  });
  return items;
}