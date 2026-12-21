// MobileShell: app bar (route title · Today · view switch · bell),
// week strip with swipe-between-weeks, content outlet, bottom nav with the
// raised FAB (tap = quick-add, long-press = New task/event/routine), the
// timer mini-bar, an offline banner and the notifications/quick-add sheets.
import { useCallback, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { LocalDate, ViewKind, Weekday } from '@prime/contracts';
import { useOnline } from '../hooks/useOnline.ts';
import { useOutbox } from '../api/outbox.ts';
import { useSettings, useSpaces } from '../hooks/useQueries.ts';
import { useUi } from '../state/ui.ts';
import { Icon, type IconName } from '../ui/index.ts';
import { Slot } from './slots.tsx';
import { colorsFor, useCalendarRange, useResolvedWeekStart, weekStartDate } from '../features/calendar/data.ts';
import { TimerMiniBar } from '../features/timer/TimerMiniBar.tsx';
import { MobileQuickAdd } from '../features/mobile/MobileQuickAdd.tsx';
import { NotificationsSheet, useUnreadNotifications } from '../features/mobile/NotificationsSheet.tsx';
import { useNotificationsUi } from '../features/mobile/notificationsUi.ts';
import { useLongPress } from '../features/mobile/gestures/useLongPress.ts';
import { useSwipe } from '../features/mobile/gestures/useSwipe.ts';
import { useQuickAdd } from '../features/quickadd/store.ts';
import { inVisibleSpace } from '../features/sidebar/backlog.ts';
import { useOverdueTasks } from '../features/sidebar/useQueries.ts';
import { colorProps } from '../lib/color.ts';
import '../features/mobile/mobile.css';

const VIEWS: ViewKind[] = ['day', 'week', 'month', 'agenda'];

interface NavItem {
  id: string;
  label: string;
  icon: IconName;
  to: string;
}

function todayIn(tz: string): LocalDate {
  return Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString() as LocalDate;
}

export function MobileShell() {
  const { t } = useTranslation('mobile');
  const navigate = useNavigate();
  const location = useLocation();
  const online = useOnline();
  const pending = useOutbox((s) => s.pendingCount);
  const setQuickAddOpen = useUi((s) => s.setQuickAddOpen);
  const { data: settings } = useSettings();
  const { data: spaces } = useSpaces();
  const { data: overdue } = useOverdueTasks();
  const unread = useUnreadNotifications();

  const tz = settings?.timezone ?? 'UTC';
  const today = todayIn(tz);
  const pathname = location.pathname;
  const search = (location.search ?? {}) as { view?: string; date?: string };
  const defaultView: ViewKind = settings?.defaultViewMobile ?? 'day';
  const view: ViewKind = VIEWS.includes(search.view as ViewKind) ? (search.view as ViewKind) : defaultView;
  const date = (search.date as LocalDate | undefined) ?? today;

  const overdueCount = useMemo(
    () => (overdue ?? []).filter((task) => inVisibleSpace(task.spaceId, task.projectId, spaces)).length,
    [overdue, spaces],
  );

  const nav: NavItem[] = [
    { id: 'calendar', label: t('nav.calendar'), icon: 'calendar', to: '/calendar' },
    { id: 'backlog', label: t('nav.backlog'), icon: 'list', to: '/m/backlog' },
    { id: 'upcoming', label: t('nav.upcoming'), icon: 'trending-up', to: '/m/upcoming' },
    { id: 'more', label: t('nav.more'), icon: 'more-horizontal', to: '/m/more' },
  ];
  const active = pathname.startsWith('/m/') ? pathname : '/calendar';

  const isCalendar = pathname === '/calendar' || pathname.startsWith('/calendar');
  const title = isCalendar
    ? Temporal.PlainDate.from(date).toLocaleString('en', { month: 'long' })
    : pathname.startsWith('/m/backlog')
      ? t('backlog.title')
      : pathname.startsWith('/m/upcoming')
        ? t('upcoming.title')
        : pathname.startsWith('/reports')
          ? t('more.reports')
          : pathname.startsWith('/settings')
            ? t('more.settings')
            : pathname.startsWith('/admin')
              ? t('more.admin')
              : t('more.title');

  const goToday = useCallback(() => {
    navigate({ to: '/calendar', search: { view, date: today } });
  }, [navigate, view, today]);

  return (
    <div className="m-app">
      <header className="m-appbar">
        <span className="m-appbar__title">{title}</span>
        {isCalendar && (
          <button className="btn btn--ghost btn--icon tip" aria-label={t('appbar.today')} onClick={goToday}>
            <Icon name="calendar" />
          </button>
        )}
        {isCalendar && <ViewMenuButton />}
        <button
          className="btn btn--ghost btn--icon tip"
          aria-label={t('appbar.notifications')}
          style={{ position: 'relative' }}
          onClick={() => useNotificationsUi.getState().setOpen(true)}
        >
          <Icon name="bell" />
          {unread > 0 && (
            <span className="badge badge--count badge--danger" style={{ position: 'absolute', top: 3, right: 2 }}>
              {unread}
            </span>
          )}
        </button>
      </header>

      {isCalendar && (view === 'day' || view === 'week') && <WeekStrip date={date} view={view} />}

      {!online && (
        <div className="mw-banner-bar">
          <Icon name="wifi-off" />
          <span>
            {t('offline')}
            {pending > 0 && <span>{t('offlinePending', { count: pending })}</span>}
          </span>
        </div>
      )}

      <main className="m-content">
        <Outlet />
      </main>

      <Slot name="drawer" />
      <TimerMiniBar />
      <BottomNav nav={nav} active={active} overdueCount={overdueCount} onQuickAdd={() => setQuickAddOpen(true)} />

      <MobileQuickAdd />
      <NotificationsSheet />
    </div>
  );
}

/** App-bar view switcher: Day / Week / Month / Agenda menu. */
function ViewMenuButton() {
  const { t } = useTranslation('mobile');
  const navigate = useNavigate();
  const location = useLocation();
  const [openMenu, setOpenMenu] = useState(false);
  const search = (location.search ?? {}) as { view?: string; date?: string };
  const view: ViewKind = VIEWS.includes(search.view as ViewKind) ? (search.view as ViewKind) : 'day';

  const switchTo = (next: ViewKind) => {
    setOpenMenu(false);
    navigate({ to: '/calendar', search: { view: next, date: search.date } });
  };

  return (
    <>
      <button
        className="btn btn--ghost btn--icon tip"
        aria-label={t('appbar.switchView')}
        onClick={() => setOpenMenu((v) => !v)}
      >
        <Icon name="columns" />
      </button>
      {openMenu && (
        <>
          <div
            className="mw-viewmenu-scrim"
            onClick={() => setOpenMenu(false)}
            aria-hidden="true"
          />
          <div className="mw-viewmenu" role="menu">
            <span className="mw-viewmenu__arrow" />
            {VIEWS.map((v) => (
              <button
                key={v}
                type="button"
                role="menuitem"
                className={['mw-viewmenu__item', v === view && 'is-active'].filter(Boolean).join(' ')}
                onClick={() => switchTo(v)}
              >
                {t(`appbar.view.${v}`)}
                {v === view && <Icon name="check" />}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** Week strip: 7 day pills with per-day dots; tap a day, swipe between weeks. */
function WeekStrip({ date, view }: { date: LocalDate; view: ViewKind }) {
  const { t } = useTranslation('mobile');
  const navigate = useNavigate();
  const { data: settings } = useSettings();
  const { data: spaces } = useSpaces();
  const tz = settings?.timezone ?? 'UTC';
  const weekStart: Weekday = useResolvedWeekStart();
  const today = todayIn(tz);

  const weekDates = useMemo(() => {
    const monday = weekStartDate(date, weekStart);
    return Array.from({ length: 7 }, (_, i) =>
      Temporal.PlainDate.from(monday).add({ days: i }).toString(),
    ) as LocalDate[];
  }, [date, weekStart]);

  const { data: calData } = useCalendarRange(weekDates[0] as LocalDate, weekDates[6] as LocalDate);

  const dotsByDate = useMemo(() => {
    const out = new Map<string, string[]>();
    const push = (d: LocalDate, spaceId: string, projectId: string | null) => {
      if (!inVisibleSpace(spaceId, projectId, spaces)) return;
      const { color } = colorsFor(spaces, spaceId, projectId);
      const list = out.get(d) ?? [];
      if (list.length < 2 && !list.includes(color)) list.push(color);
      out.set(d, list);
    };
    for (const task of calData?.tasks ?? []) {
      if (task.startAt == null) continue;
      const d = Temporal.Instant.fromEpochMilliseconds(task.startAt).toZonedDateTimeISO(tz).toPlainDate().toString();
      push(d as LocalDate, task.spaceId, task.projectId);
    }
    for (const event of calData?.eventInstances ?? []) {
      const d = Temporal.Instant.fromEpochMilliseconds(event.startAt).toZonedDateTimeISO(tz).toPlainDate().toString();
      push(d as LocalDate, event.spaceId, event.projectId);
    }
    return out;
  }, [calData, spaces, tz]);

  const { onPointerDown } = useSwipe({
    threshold: 56,
    onSwipe: (direction) => {
      const step = direction === 'left' ? 7 : -7;
      const next = Temporal.PlainDate.from(date).add({ days: step }).toString() as LocalDate;
      navigate({ to: '/calendar', search: { view, date: next } });
    },
  });

  return (
    <div className="m-weekstrip" onPointerDown={onPointerDown} role="tablist" aria-label={t('weekstrip.label')}>
      {weekDates.map((d) => {
        const isToday = d === today;
        const isSelected = d === date;
        return (
          <button
            key={d}
            type="button"
            role="tab"
            aria-selected={isSelected}
            className={['m-weekstrip__day', isSelected && 'is-selected', isToday && 'is-today'].filter(Boolean).join(' ')}
            aria-label={t('weekstrip.day', { weekday: t(`weekday.${Temporal.PlainDate.from(d).dayOfWeek}`), day: String(Temporal.PlainDate.from(d).day) })}
            onClick={() => navigate({ to: '/calendar', search: { view, date: d } })}
          >
            <span className="m-weekstrip__wd">{t(`weekday.${Temporal.PlainDate.from(d).dayOfWeek}`)}</span>
            <span className="m-weekstrip__num">{String(Temporal.PlainDate.from(d).day)}</span>
            <span className="m-weekstrip__dots">
              {(dotsByDate.get(d) ?? []).map((color) => {
                const dotColor = colorProps(color);
                return (
                  <span
                    key={color}
                    className={['dot', dotColor.className].filter(Boolean).join(' ')}
                    style={dotColor.style}
                  />
                );
              })}
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface BottomNavProps {
  nav: NavItem[];
  active: string;
  overdueCount: number;
  onQuickAdd: () => void;
}

function BottomNav({ nav, active, overdueCount, onQuickAdd }: BottomNavProps) {
  const { t } = useTranslation('mobile');
  const navigate = useNavigate();
  const quickAdd = useQuickAdd((s) => s.openWith);
  const [menuOpen, setMenuOpen] = useState(false);
  // Swallow the click that follows a long-press: it lands on the freshly
  // rendered scrim and would otherwise close the menu immediately.
  const suppressScrimClick = useRef(false);

  const longPress = useLongPress({
    delay: 500,
    onLongPress: () => {
      suppressScrimClick.current = true;
      setMenuOpen(true);
    },
  });

  const fabActions = [
    { id: 'task', icon: 'check-circle' as const, label: t('fab.newTask'), run: () => quickAdd('') },
    { id: 'event', icon: 'calendar' as const, label: t('fab.newEvent'), run: () => quickAdd('@event ') },
    { id: 'routine', icon: 'repeat' as const, label: t('fab.newRoutine'), run: () => quickAdd('* ') },
  ];

  const onFabTap = () => {
    if (longPress.didLongPress()) return;
    onQuickAdd();
  };

  return (
    <nav className="m-bottomnav">
      {nav.map((item) => (
        <button
          key={item.id}
          type="button"
          className={['m-nav__item', active === item.to && 'is-active'].filter(Boolean).join(' ')}
          onClick={() => navigate({ to: item.to })}
        >
          <span className="m-nav__icon">
            <Icon name={item.icon} />
            {item.id === 'upcoming' && overdueCount > 0 && (
              <span className="m-nav__badge" title={t('nav.overdueBadge', { count: overdueCount })}>
                {overdueCount}
              </span>
            )}
          </span>
          {item.label}
        </button>
      ))}

      <button
        type="button"
        className="m-fab"
        aria-label={t('nav.quickAdd')}
        onPointerDown={longPress.onPointerDown}
        onPointerUp={longPress.onPointerUp}
        onPointerMove={longPress.onPointerMove}
        onPointerCancel={longPress.onPointerCancel}
        onPointerLeave={longPress.onPointerLeave}
        onClick={onFabTap}
      >
        <Icon name="plus" />
      </button>

      {menuOpen && (
        <>
          <div
            className="mw-fabmenu-scrim"
            onClick={() => {
              if (suppressScrimClick.current) {
                suppressScrimClick.current = false;
                return;
              }
              setMenuOpen(false);
            }}
            aria-hidden="true"
          />
          <div className="mw-fabmenu" role="menu">
            {fabActions.map((action) => (
              <button
                key={action.id}
                type="button"
                role="menuitem"
                className="mw-fabmenu__item"
                onClick={() => {
                  setMenuOpen(false);
                  action.run();
                }}
              >
                <Icon name={action.icon} />
                {action.label}
              </button>
            ))}
            <span className="mw-fabmenu__arrow" />
          </div>
        </>
      )}
    </nav>
  );
}
