// Drawer host (shell slot "drawer"): syncs the URL `item` search param with
// `state/ui` drawer state and renders the right editor; also hosts the
// space/project modals and the scope dialog.
import { useCallback, useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import type { DrawerState } from '../../state/ui.ts';
import { useUi } from '../../state/ui.ts';
import { parseItem } from './hooks.ts';
import { TaskDrawer } from './TaskDrawer.tsx';
import { EventDrawer } from './EventDrawer.tsx';
import { RoutineDrawer } from './RoutineDrawer.tsx';
import { SpaceModal } from './SpaceModal.tsx';
import { ProjectModal } from './ProjectModal.tsx';
import { ScopeDialog } from './ScopeDialog.tsx';

export function DrawerHost() {
  const location = useLocation();
  const navigate = useNavigate();
  const drawer = useUi((s) => s.drawer);
  const openDrawer = useUi((s) => s.openDrawer);
  const closeDrawer = useUi((s) => s.closeDrawer);

  const search = useMemo(() => (location.search ?? {}) as Record<string, unknown>, [location.search]);
  const item = typeof search.item === 'string' ? search.item : undefined;
  const fromItem = useMemo(() => (item ? toDrawerState(parseItem(item)) : null), [item]);

  // URL is the source of truth: mirror `item=task:<id>|event:<key>|routine:<id>`.
  useEffect(() => {
    if (!fromItem) return;
    const current = useUi.getState().drawer;
    if (current && `${current.kind}:${current.id}` === item) return;
    if (current?.kind === fromItem.kind && current.id === fromItem.id) return;
    openDrawer(fromItem);
  }, [fromItem, openDrawer, item]);

  const close = useCallback(() => {
    closeDrawer();
    const next = { ...search };
    if ('item' in next) delete next.item;
    navigate({ to: location.pathname, search: next });
  }, [closeDrawer, search, navigate, location.pathname]);

  const active = drawer ?? fromItem;

  return (
    <>
      {active?.kind === 'task' && active.id != null && (
        <TaskDrawer key={active.id} id={active.id} initialTab={active.tab} onClose={close} />
      )}
      {active?.kind === 'event' && active.id != null && (
        <EventDrawer key={active.id} itemKey={active.id} initialTab={active.tab} onClose={close} />
      )}
      {active?.kind === 'routine' && active.id != null && (
        <RoutineDrawer key={active.id} id={active.id} initialTab={active.tab} onClose={close} />
      )}
      <SpaceModal />
      <ProjectModal />
      <ScopeDialog />
    </>
  );
}

function toDrawerState(parsed: ReturnType<typeof parseItem>): DrawerState | null {
  if (!parsed) return null;
  if (parsed.kind === 'event') {
    const id = parsed.occurrence ? `${parsed.id}@${parsed.occurrence}` : parsed.id;
    return { kind: 'event', id };
  }
  return { kind: parsed.kind, id: parsed.id };
}
