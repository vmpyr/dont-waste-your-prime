// Public entry points for opening drawers/modals (consumed by other
// features: calendar, sidebar, quick-add). Drawer kinds + ids live in
// state/ui; the modals + scope dialog live in this feature's store.
import type { RoutineDraft, Scope } from '@prime/contracts';
import { useUi } from '../../state/ui.ts';
import { useDrawerFeature } from './state.ts';

export function openTaskDrawer(id: string, tab?: string): void {
  useUi.getState().openDrawer({ kind: 'task', id, ...(tab ? { tab } : {}) });
}

export function openEventDrawer(key: string): void {
  // The key may carry an occurrence date (`eventId@occurrence`); EventDrawer
  // parses it back for scope decisions.
  useUi.getState().openDrawer({ kind: 'event', id: key });
}

export function openRoutineDrawer(id: string | 'new', draft?: RoutineDraft): void {
  useDrawerFeature.getState().setNewRoutineDraft(draft ?? null);
  useUi.getState().openDrawer({ kind: 'routine', id: id === 'new' ? 'new' : id });
}

export function openSpaceModal(spaceId: string | 'new'): void {
  useDrawerFeature.getState().openSpaceModal({ spaceId });
}

export function openProjectModal(spaceId: string, projectId: string | 'new'): void {
  useDrawerFeature.getState().openProjectModal({ spaceId, projectId });
}

export function openScopeDialog(request: {
  title: string;
  itemLabel: string;
  variant: 'edit' | 'delete';
  defaultScope?: Scope;
  followingDate?: string;
  onApply: (scope: Scope) => void;
}): void {
  useDrawerFeature.getState().openScope({
    title: request.title,
    itemLabel: request.itemLabel,
    variant: request.variant,
    defaultScope: request.defaultScope ?? 'this',
    followingDate: request.followingDate,
    onApply: request.onApply,
  });
}
