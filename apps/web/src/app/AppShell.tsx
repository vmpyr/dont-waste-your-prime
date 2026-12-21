import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Outlet, useLocation, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { logout, type LocalDate, type ViewKind } from '@prime/contracts';
import { addDays } from '@prime/core';
import { IconButton, Button, Popover, Menu, Kbd, Icon, type MenuItem } from '../ui/index.ts';
import { Slot } from './slots.tsx';
import { getCommand, registerCalendarNav, registerNavigation, registerViewNav } from './commands.ts';
import { useMe, useInstance } from '../hooks/useQueries.ts';
import { useBreakpoint } from '../hooks/useBreakpoint.ts';
import { useOnline } from '../hooks/useOnline.ts';
import { useResolvedLocale } from '../hooks/useResolvedLocale.ts';
import { useUi } from '../state/ui.ts';
import { useOutbox } from '../api/outbox.ts';
import { api } from '../api/client.ts';
import { clearSession } from '../features/auth/session.ts';
import { openShortcuts } from '../features/settings/ShortcutsSheet.tsx';
import { formatDateRange } from '../lib/format.ts';
import { colorProps } from '../lib/color.ts';

const VIEW_LABEL: ViewKind[] = ['day', 'week', 'month', 'agenda'];

function todayIn(tz: string): LocalDate {
  return Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString() as LocalDate;
}

function shift(date: LocalDate, view: ViewKind, dir: -1 | 1): LocalDate {
  const d = Temporal.PlainDate.from(date);
  const step: Record<ViewKind, Temporal.Duration> = {
    day: { days: dir },
    week: { weeks: dir },
    month: { months: dir },
    agenda: { weeks: dir },
  } as Record<ViewKind, Temporal.Duration>;
  return d.add(step[view]).toString() as LocalDate;
}

function weekRange(date: LocalDate, weekStart: number): { from: LocalDate; to: LocalDate } {
  const d = Temporal.PlainDate.from(date);
  const delta = (d.dayOfWeek - weekStart + 7) % 7;
  const start = d.subtract({ days: delta });
  return {
    from: start.toString() as LocalDate,
    to: start.add({ days: 6 }).toString() as LocalDate,
  };
}

export function AppShell() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: me } = useMe();
  const { data: instance } = useInstance();
  const breakpoint = useBreakpoint();
  const online = useOnline();
  const pending = useOutbox((s) => s.pendingCount);
  const sidebarOpen = useUi((s) => s.sidebarOpen);
  const setSidebarOpen = useUi((s) => s.setSidebarOpen);
  const setQuickAddOpen = useUi((s) => s.setQuickAddOpen);
  // Track the route the menu was opened on so navigation closes it without an effect.
  const [profileMenu, setProfileMenu] = useState({ open: false, path: location.pathname });
  const profileMenuOpen = profileMenu.open && profileMenu.path === location.pathname;
  const setProfileMenuOpen = (open: boolean) => setProfileMenu({ open, path: location.pathname });

  const tz = me?.settings.timezone ?? 'UTC';
  const locale = useResolvedLocale(me?.settings);
  const search = (location.search ?? {}) as { view?: string; date?: string };
  const view = (VIEW_LABEL.includes(search.view as ViewKind) ? search.view : undefined) as ViewKind | undefined;
  const defaultView: ViewKind =
    breakpoint === 'mobile'
      ? (me?.settings.defaultViewMobile ?? 'day')
      : (me?.settings.defaultViewDesktop ?? 'week');
  const effectiveView: ViewKind = view ?? defaultView;
  const date = (search.date as LocalDate | undefined) ?? todayIn(tz);
  const today = todayIn(tz);

  // Inject navigation for the command registry.
  useEffect(() => {
    registerNavigation((to) => navigate({ to }));
  }, [navigate]);

  const goTo = useCallback(
    (view: ViewKind, date: LocalDate) => navigate({ to: '/calendar', search: { view, date } }),
    [navigate],
  );

  const goToday = useCallback(() => {
    if (location.pathname.startsWith('/calendar')) {
      navigate({ to: '/calendar', search: { view: effectiveView, date: today } });
    } else {
      navigate({ to: '/calendar' });
    }
  }, [location.pathname, navigate, effectiveView, today]);

  const shiftView = useCallback(
    (dir: -1 | 1) => {
      if (!location.pathname.startsWith('/calendar')) {
        navigate({ to: '/calendar' });
        return;
      }
      const v = effectiveView;
      goTo(v, shift(date, v, dir));
    },
    [location.pathname, navigate, effectiveView, date, goTo],
  );

  useEffect(() => registerCalendarNav(goToday, shiftView), [goToday, shiftView]);
  useEffect(() => registerViewNav((v) => goTo(v as ViewKind, date)), [goTo, date]);

  const range = useMemo(() => {
    const d = Temporal.PlainDate.from(date);
    if (effectiveView === 'day') {
      return new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(Date.UTC(d.year, d.month - 1, d.day)));
    }
    if (effectiveView === 'month') {
      return new Intl.DateTimeFormat('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(Date.UTC(d.year, d.month - 1, 1)));
    }
    if (effectiveView === 'agenda') {
      return formatDateRange(date, addDays(date, 29));
    }
    const { from, to } = weekRange(date, locale.weekStart);
    return formatDateRange(from, to);
  }, [date, effectiveView, locale.weekStart]);

  const initials = useMemo(() => {
    const name = me?.user.name ?? '';
    return name
      .split(' ')
      .map((p) => p[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  }, [me]);

  const avatarProps = colorProps(me?.user.avatarColor);
  const isAdmin = me?.user.role === 'admin';
  const canUseCalendar = location.pathname.startsWith('/calendar');
  const isAdminPath = location.pathname.startsWith('/admin');
  const planWeek = getCommand('plan.week');

  const signOut = useCallback(async () => {
    try {
      await api(logout, {});
    } catch {
      // Session may already be gone; clearing the local cache is what matters.
    }
    clearSession();
    navigate({ to: '/login' });
  }, [navigate]);

  return (
    <div className={['app', (!canUseCalendar || !sidebarOpen) && 'app--no-sidebar'].filter(Boolean).join(' ')}>
      <header className="topbar">
        <IconButton icon="panel-left" label={t('shell.toggleSidebar')} onClick={() => setSidebarOpen(!sidebarOpen)} />
        <a className="logo" href="/calendar" onClick={(e) => { e.preventDefault(); navigate({ to: '/calendar' }); }}>
          <svg className="logo-mark" viewBox="0 0 24 24" aria-hidden="true" style={{ width: 20, height: 20 }}>
            <rect x="3" y="3" width="18" height="18" rx="5" fill="var(--accent)" />
            <circle cx="12" cy="12" r="6.5" fill="none" stroke="var(--on-accent)" strokeWidth="1.8" />
            <path d="M12 7.8V12l3 1.8" fill="none" stroke="var(--on-accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Prime
        </a>

        <Button variant="ghost" size="sm" onClick={goToday}>
          {t('shell.today')}
        </Button>

        <div className="row" style={{ display: 'inline-flex', gap: 2 }}>
          <IconButton icon="chevron-left" size="sm" label={t('shell.previous')} onClick={() => shiftView(-1)} />
          <IconButton icon="chevron-right" size="sm" label={t('shell.next')} onClick={() => shiftView(1)} />
        </div>

        {canUseCalendar && (
          <button className="btn btn--ghost topbar__range" onClick={() => goToday()}>
            {range}
          </button>
        )}

        <div className="topbar__spacer" />

        {canUseCalendar && (
          <div className="segmented">
            {VIEW_LABEL.map((v) => (
              <button
                key={v}
                className={['segmented__item', v === effectiveView && 'is-active'].filter(Boolean).join(' ')}
                onClick={() => goTo(v, date)}
              >
                {t(`shell.view.${v}`)}
              </button>
            ))}
          </div>
        )}

        <button className="quickadd" onClick={() => setQuickAddOpen(true)}>
          <Icon name="plus" />
          <span className="quickadd__label">{t('shell.quickAdd')}</span>
          <Kbd>N</Kbd>
        </button>

        {canUseCalendar && planWeek && (
          <Button variant="secondary" size="sm" onClick={() => planWeek.handler()}>
            <Icon name="sparkles" />
            {t('shell.planWeek')}
            <Kbd>P</Kbd>
          </Button>
        )}

        {breakpoint !== 'mobile' && !isAdminPath && <Slot name="timerChip" />}
        <Slot name="notifications" />

        <Popover
          placement="bottom-end"
          open={profileMenuOpen}
          onOpenChange={setProfileMenuOpen}
          trigger={
            <button className={['avatar', avatarProps.className].filter(Boolean).join(' ')} style={{ '--avatar-bg': 'var(--c)', ...avatarProps.style } as CSSProperties} aria-label={me?.user.name}>
              {initials || '?'}
            </button>
          }
          content={
            <Menu
              items={[
                { id: 'settings', icon: 'settings', label: t('shell.menu.settings'), onSelect: () => { setProfileMenuOpen(false); navigate({ to: '/settings/profile' }); } },
                ...(isAdmin
                  ? ([{ id: 'admin', icon: 'shield' as const, label: t('shell.menu.admin'), onSelect: () => { setProfileMenuOpen(false); navigate({ to: '/admin/users' }); } }] as MenuItem[])
                  : []),
                { id: 'reports', icon: 'bar-chart', label: t('shell.menu.reports'), onSelect: () => { setProfileMenuOpen(false); navigate({ to: '/reports' }); } },
                { id: 'shortcuts', icon: 'keyboard', label: t('shell.menu.shortcuts'), onSelect: () => { setProfileMenuOpen(false); openShortcuts(); } },
                ...(instance
                  ? ([{ id: 'source', icon: 'code' as const, label: t('shell.menu.source'), onSelect: () => { setProfileMenuOpen(false); window.open(instance.sourceUrl, '_blank', 'noopener,noreferrer'); } }] as MenuItem[])
                  : []),
                { id: 'signout', icon: 'log-out', label: t('shell.menu.signout'), danger: true, onSelect: () => { setProfileMenuOpen(false); void signOut(); } },
              ]}
            />
          }
        />
      </header>

      {canUseCalendar && (
        <div className="sidebar">
          <Slot name="sidebar" />
        </div>
      )}

      <main className="canvas">
        <Outlet />
      </main>

      <Slot name="drawer" />

      {!online && (
        <div className="banner banner--warning" style={{ position: 'fixed', top: 52, left: 0, right: 0, zIndex: 25, borderRadius: 0 }}>
          <Icon name="wifi-off" />
          <div className="banner__body">
            {t('shell.offline')}
            {pending > 0 && <span>{t('shell.offlinePending', { count: pending })}</span>}
          </div>
        </div>
      )}
    </div>
  );
}