// Calendar screen — the whole calendar feature wired together:
// view/date/item live in the URL; the drawer opens via state/ui; block context
// menu, Move-to dialog, drag ghost and inline-create live here.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { FloatingPortal } from '@floating-ui/react';
import { Menu } from '../../ui/index.ts';
import { api } from '../../api/client.ts';
import { useAction } from '../../api/actions.ts';
import { useSettings, useSpaces } from '../../hooks/useQueries.ts';
import { useBreakpoint } from '../../hooks/useBreakpoint.ts';
import { useSelection, type Selection } from '../../state/selection.ts';
import { useUi } from '../../state/ui.ts';
import { useToasts } from '../../state/toasts.ts';
import { undoLast } from '../../state/undo.ts';
import { duplicateTask, startTimer, type EventInstanceDTO, type Scope, type TaskDTO } from '@prime/contracts';
import './calendar.css';
import './commands.ts';
import { calendarDeleteTaskAction, calendarDeleteEventAction } from './actions.ts';
import { openScopeDialog } from '../drawer/index.ts';
import { useResolvedWeekStart } from './data.ts';
import { WeekView } from './views/WeekView.tsx';
import { DayView } from './views/DayView.tsx';
import { MonthView } from './views/MonthView.tsx';
import { AgendaView } from './views/AgendaView.tsx';
import { DragGhost } from './drag/DragGhost.tsx';
import { MoveToDialog } from './drag/MoveToDialog.tsx';
import { sizeClass } from './block/blockModel.ts';
import type { DragItemInfo } from './drag/controller.ts';
import { isDraggableItem } from './drag/locked.ts';
import { blockMenuItems, useCalendarMenu, type BlockActions, type MenuItemInfo } from './menu.ts';
import { getCalendarKeyActions, setCalendarKeyActions } from './keys.ts';
import { getOverlayLayer } from './overlaySlot.ts';
import { openCompletion, openSkip } from '../completion/index.ts';
import { openSuggest } from '../suggest/index.ts';

type ViewKind = 'day' | 'week' | 'month' | 'agenda';
const VIEWS: ViewKind[] = ['day', 'week', 'month', 'agenda'];

export default function CalendarScreen() {
  const { t } = useTranslation('calendar');
  const { t: td } = useTranslation('drawer');
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const breakpoint = useBreakpoint();
  const { data: settings } = useSettings();
  const { data: spaces } = useSpaces();
  const tz = settings?.timezone ?? 'Europe/Berlin';

  const search = (location.search ?? {}) as {
    view?: string;
    date?: string;
    item?: string;
    complete?: string;
  };
  const defaultView: ViewKind =
    breakpoint === 'mobile'
      ? (settings?.defaultViewMobile ?? 'day')
      : (settings?.defaultViewDesktop ?? 'week');
  const view: ViewKind = VIEWS.includes(search.view as ViewKind)
    ? (search.view as ViewKind)
    : defaultView;
  const today = useMemo(() => Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString(), [tz]);
  const date = (search.date as string | undefined) ?? today;
  const item = search.item;

  const [moveItem, setMoveItem] = useState<DragItemInfo | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const processedItem = useRef<string | null>(null);
  const processedComplete = useRef<string | null>(null);

  const weekStart = useResolvedWeekStart();
  const defaultSpaceId = settings?.lastUsedSpaceId ?? spaces?.find((s) => s.visible)?.id ?? '';

  const delTaskAction = useAction(calendarDeleteTaskAction);
  const delEventAction = useAction(calendarDeleteEventAction);

  const overlay = getOverlayLayer();

  // URL `item` → select + open the drawer ( renders the drawer).
  useEffect(() => {
    if (!item || item === processedItem.current) return;
    processedItem.current = item;
    if (item.startsWith('task:')) {
      const id = item.slice(5);
      useSelection.getState().select({ kind: 'task', id });
      useUi.getState().openDrawer({ kind: 'task', id });
    } else if (item.startsWith('event:')) {
      // The key may carry an occurrence (`eventId@date`) — hand it to the
      // drawer so it edits the occurrence, not the series.
      const key = item.slice(6);
      useSelection.getState().select({ kind: 'event', id: key });
      useUi.getState().openDrawer({ kind: 'event', id: key });
    }
  }, [item, queryClient]);

  // URL `complete=1` → open the completion entry for the selected task.
  useEffect(() => {
    if (!search.complete || search.complete === processedComplete.current) return;
    processedComplete.current = search.complete;
    const id = item?.startsWith('task:') ? item.slice(5) : null;
    if (id) openCompletion(id, null);
  }, [search.complete, item]);

  // Selection-driven keyboard actions dispatched on the grid/window.
  useEffect(() => {
    setCalendarKeyActions({
      moveTo: openMoveDialog,
      del: () => {
        const sel = selectionOf();
        if (sel && (sel.kind === 'task' || sel.kind === 'event')) delItem(sel.kind, sel.id);
      },
      openSelected: () => {
        const sel = selectionOf();
        if (sel && (sel.kind === 'task' || sel.kind === 'event')) openItem(sel.kind, sel.id);
      },
    });
  });

  // Window fallback for calendar shortcuts when focus is outside the grid.
  // Completion/skip (c/x) are global commands owned by the completion feature.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target;
      if (target instanceof Element && target.matches('input, textarea, [contenteditable="true"]'))
        return;
      if (target instanceof Element && target.closest('.cal')) return; // the grid handles its own keys
      const sel = useSelection.getState().selection;
      const keys = getCalendarKeyActions();
      if (e.key === 'e' || e.key === 'E') {
        keys.moveTo();
        e.preventDefault();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (sel) {
          keys.del();
          e.preventDefault();
        }
      } else if (e.key === 'Enter') {
        if (sel) {
          keys.openSelected();
          e.preventDefault();
        }
      } else if (e.key === 'Escape') {
        useSelection.getState().clear();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function selectionOf(): Selection | null {
    return useSelection.getState().selection;
  }

  function openItem(type: 'task' | 'event', id: string): void {
    useSelection.getState().select({ kind: type, id });
    navigate({
      to: '/calendar',
      search: { view, date, item: type === 'task' ? `task:${id}` : `event:${id}` },
    });
    // Event ids are instance keys (`eventId@occurrence`); the drawer parses it.
    useUi.getState().openDrawer({ kind: type, id });
  }

  function openMoveDialog(): void {
    const sel = selectionOf();
    if (!sel || (sel.kind !== 'task' && sel.kind !== 'event')) return;
    const found = resolveItem(queryClient, sel.kind, sel.id);
    if (!found) return;
    if (found.type === 'task' && !isDraggableItem({ type: 'task', status: found.task?.status })) return;
    const durationMin =
      found.type === 'task'
        ? found.estimateMin
        : Math.max(1, Math.round((found.endAt - found.startAt) / 60000));
    setMoveItem({
      id: found.type === 'event' ? (found.key ?? found.id) : found.id,
      type: found.type,
      title: found.title,
      color: 'graphite',
      projectColor: null,
      startAt: found.startAt,
      endAt: found.endAt,
      durationMin,
      size: sizeClass(durationMin),
      routineId: found.routineId,
      occurrenceKey: found.occurrenceDate,
      taskId: found.eventId,
      status: found.task?.status,
    });
    setMoveOpen(true);
  }

  function moveFromMenu(info: MenuItemInfo): void {
    if (info.type === 'task' && !isDraggableItem({ type: 'task', status: info.status })) return;
    const durationMin = Math.max(1, Math.round(((info.endAt ?? 0) - (info.startAt ?? 0)) / 60000));
    setMoveItem({
      id: info.id,
      type: info.type,
      title: info.title,
      color: 'graphite',
      projectColor: null,
      startAt: info.startAt ?? 0,
      endAt: (info.endAt ?? info.startAt ?? 0) + (durationMin <= 1 ? 3600000 : 0),
      durationMin: durationMin <= 1 ? 60 : durationMin,
      size: sizeClass(durationMin),
      routineId: info.routineId,
      occurrenceKey: info.occurrenceKey,
      taskId: info.eventId,
      status: info.status,
    });
    setMoveOpen(true);
  }

  function delItem(kind: 'task' | 'event', id: string): void {
    const found = resolveItem(queryClient, kind, id);
    if (!found) return;
    useSelection.getState().clear();
    const close = () => void navigate({ to: '/calendar', search: { view, date } });
    const showDeleted = () =>
      useToasts.getState().show({
        variant: 'default',
        message: t('toast.deleted', { title: found.title }),
        duration: 8000,
        actions: [{ label: t('drag.undo'), onClick: () => void undoLast() }],
      });
    if (kind === 'task') {
      delTaskAction.run({ params: { id }, snapshot: found.task });
      showDeleted();
      close();
      return;
    }
    // Recurring occurrences ask for a scope before deleting.
    const evId = found.eventId ?? id;
    const occurrence = occurrenceOf(found.key ?? '');
    const runDelete = (scope?: Scope) => {
      delEventAction.run(
        occurrence && scope
          ? { params: { id: evId }, query: { occurrence, scope }, snapshot: found.instance }
          : { params: { id: evId }, snapshot: found.instance },
      );
      showDeleted();
      close();
    };
    if (found.recurring && occurrence) {
      openScopeDialog({
        title: td('event.recurringDeleteTitle'),
        itemLabel: `${found.title} · ${occurrence}`,
        variant: 'delete',
        followingDate: occurrence,
        subAllDelete: td('event.allDeleteSub'),
        onApply: runDelete,
      });
      return;
    }
    runDelete();
  }

  const common = {
    date,
    onOpenItem: openItem,
    overlayLayer: overlay ?? undefined,
    spaces,
    defaultSpaceId,
  };

  return (
    <>
      {view === 'week' && (
        <WeekView
          {...common}
          onDayClick={(d) => navigate({ to: '/calendar', search: { view: 'day', date: d } })}
        />
      )}
      {view === 'day' && (
        <DayView
          date={date}
          onOpenItem={openItem}
          overlayLayer={overlay ?? undefined}
          spaces={spaces}
          defaultSpaceId={defaultSpaceId}
        />
      )}
      {view === 'month' && <MonthView date={date} onOpenItem={openItem} />}
      {view === 'agenda' && <AgendaView date={date} onOpenItem={openItem} />}

      <ContextMenuHost onAction={openItem} queryClient={queryClient} onMove={moveFromMenu} />

      <MoveToDialog
        key={String(moveOpen)}
        open={moveOpen}
        onOpenChange={setMoveOpen}
        item={moveItem}
        tz={tz}
        weekStart={weekStart}
        defaultDate={today}
      />

      <DragGhost />
    </>
  );
}

function occurrenceOf(key: string): string | null {
  if (!key) return null;
  const at = key.indexOf('@');
  return at === -1 ? null : key.slice(at + 1);
}

interface ResolvedItem {
  type: 'task' | 'event';
  id: string;
  key?: string;
  title: string;
  startAt: number;
  endAt: number;
  estimateMin: number;
  routineId: string | null;
  occurrenceDate: string | null;
  eventId?: string;
  recurring?: boolean;
  /** Raw DTOs for delete-undo snapshots. */
  task?: TaskDTO;
  instance?: EventInstanceDTO;
}

function resolveItem(
  queryClient: ReturnType<typeof useQueryClient>,
  kind: 'task' | 'event',
  id: string,
): ResolvedItem | null {
  const caches = queryClient.getQueriesData({ queryKey: ['calendar'] }) as Array<
    [
      unknown,
      (
        | {
            tasks?: Array<Record<string, unknown>>;
            eventInstances?: Array<EventInstanceDTO>;
          }
        | undefined
      ),
    ]
  >;
  if (kind === 'task') {
    for (const [, data] of caches) {
      const task = data?.tasks?.find((t) => t.id === id);
      if (task) {
        return {
          type: 'task',
          id,
          title: String(task.title ?? ''),
          startAt: Number(task.startAt ?? 0),
          endAt: Number(task.endAt ?? task.startAt ?? 0),
          estimateMin: Number(task.estimateMin ?? 30),
          routineId: task.routineId == null ? null : String(task.routineId),
          occurrenceDate: task.occurrenceDate == null ? null : String(task.occurrenceDate),
          task: task as TaskDTO,
        };
      }
    }
    return null;
  }
  for (const [, data] of caches) {
    const ev = data?.eventInstances?.find((e) => e.key === id);
    if (ev) {
      const occurrenceDate = occurrenceOf(ev.key);
      return {
        type: 'event',
        id: ev.eventId,
        key: ev.key,
        title: ev.title,
        startAt: ev.startAt,
        endAt: ev.endAt,
        estimateMin: 60,
        routineId: null,
        occurrenceDate,
        eventId: ev.eventId,
        recurring: ev.recurring,
        instance: ev,
      };
    }
  }
  return null;
}

// ---- Context menu host ----

interface ContextMenuHostProps {
  onAction: (type: 'task' | 'event', id: string) => void;
  queryClient: ReturnType<typeof useQueryClient>;
  onMove: (info: MenuItemInfo) => void;
}

function ContextMenuHost({ onAction, queryClient, onMove }: ContextMenuHostProps) {
  const { t } = useTranslation('calendar');
  const { t: td } = useTranslation('drawer');
  const menu = useCalendarMenu((s) => s.menu);
  const delTaskAction = useAction(calendarDeleteTaskAction);
  const delEventAction = useAction(calendarDeleteEventAction);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close on outside click, right-click elsewhere, Escape, scroll or blur.
  useEffect(() => {
    if (!menu) return;
    const closeMenu = () => useCalendarMenu.getState().close();
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        // Right-click on another block: its onContextMenu replaces the menu
        // atomically, so skip closing here (avoids flicker/reopen).
        if (e.button === 2 && (e.target as HTMLElement | null)?.closest('.blk')) {
          return;
        }
        closeMenu();
      }
    };
    const onContextMenu = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        // If right-clicking another block, that block's onContextMenu will
        // open its menu; otherwise close this one.
        if (!(e.target as HTMLElement | null)?.closest('.blk')) {
          closeMenu();
        }
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu();
      }
    };
    const onScroll = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) return;
      closeMenu();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('contextmenu', onContextMenu, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', closeMenu);
    window.addEventListener('resize', closeMenu);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('contextmenu', onContextMenu, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', closeMenu);
      window.removeEventListener('resize', closeMenu);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [menu]);

  if (!menu) return null;
  const info = menu.item;
  const close = () => useCalendarMenu.getState().close();

  // Keep the menu inside the viewport: estimate its size from the item count
  // and clamp so it never drops below the window edge (flip/clamp).
  const showDeleted = () =>
    useToasts.getState().show({
      variant: 'default',
      message: t('toast.deleted', { title: info.title }),
      duration: 8000,
      actions: [{ label: t('drag.undo'), onClick: () => void undoLast() }],
    });

  const deleteEvent = (scope?: Scope) => {
    const evId = info.eventId ?? info.id;
    const occurrence = info.occurrenceKey ? occurrenceOf(info.occurrenceKey) : null;
    const found = resolveItem(queryClient, 'event', info.id);
    delEventAction.run(
      occurrence && scope
        ? { params: { id: evId }, query: { occurrence, scope }, snapshot: found?.instance }
        : { params: { id: evId }, snapshot: found?.instance },
    );
    showDeleted();
    useSelection.getState().clear();
    close();
  };

  const actions: BlockActions = {
    open: () => {
      onAction(info.type, info.id);
      close();
    },
    complete: () => {
      if (info.type === 'task') openCompletion(info.id);
      close();
    },
    skip: () => {
      if (info.type === 'task') openSkip(info.id);
      close();
    },
    startTimer: () => {
      if (info.type === 'task') {
        void api(startTimer, { body: { taskId: info.id } })
          .then(() => queryClient.invalidateQueries({ queryKey: ['timer'] }))
          .then(() =>
            useToasts
              .getState()
              .show({
                variant: 'default',
                message: t('toast.timerStarted', { title: info.title }),
                duration: 4000,
              }),
          );
      }
      close();
    },
    suggest: () => {
      if (info.type === 'task') {
        openSuggest(info.id, null);
      } else {
        onAction(info.type, info.id);
      }
      close();
    },
    moveTo: () => {
      onMove(info);
      close();
    },
    duplicate: () => {
      if (info.type === 'task') {
        void api(duplicateTask, { params: { id: info.id }, body: {} })
          .then(() => queryClient.invalidateQueries({ queryKey: ['calendar'] }))
          .then(() =>
            useToasts
              .getState()
              .show({
                variant: 'default',
                message: t('toast.duplicated', { title: info.title }),
                duration: 4000,
              }),
          );
      }
      close();
    },
    del: () => {
      if (info.type === 'task') {
        const found = resolveItem(queryClient, 'task', info.id);
        delTaskAction.run({ params: { id: info.id }, snapshot: found?.task });
        showDeleted();
        useSelection.getState().clear();
        close();
      } else if (info.recurring && info.occurrenceKey) {
        // Recurring occurrences ask for a scope first.
        const occurrence = occurrenceOf(info.occurrenceKey);
        useCalendarMenu.getState().close();
        openScopeDialog({
          title: td('event.recurringDeleteTitle'),
          itemLabel: `${info.title} · ${occurrence}`,
          variant: 'delete',
          followingDate: occurrence ?? undefined,
          subAllDelete: td('event.allDeleteSub'),
          onApply: deleteEvent,
        });
      } else {
        deleteEvent();
      }
    },
  };

  // Clamp the fixed position so the whole menu stays inside the viewport.
  const menuItems = blockMenuItems(info, actions, t);
  const width = 220;
  const height = 16 + menuItems.length * 36;
  const left = Math.max(4, Math.min(menu.x, window.innerWidth - width - 4));
  const top = Math.max(4, Math.min(menu.y, window.innerHeight - height - 4));

  return (
    <FloatingPortal>
      <div
        ref={menuRef}
        className="menu cal-context-menu"
        style={{ position: 'fixed', left, top, zIndex: 60 }}
        role="menu"
        tabIndex={-1}
        onKeyDown={(e) => e.key === 'Escape' && close()}
      >
        <Menu items={menuItems} />
      </div>
    </FloatingPortal>
  );
}
