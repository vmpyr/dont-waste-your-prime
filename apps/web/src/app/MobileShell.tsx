import { useLocation, useNavigate, Outlet } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Icon } from '../ui/index.ts';
import { Slot } from './slots.tsx';
import { useOnline } from '../hooks/useOnline.ts';
import { useOutbox } from '../api/outbox.ts';
import { useUi } from '../state/ui.ts';

interface NavItem {
  id: string;
  label: string;
  icon: string;
  to: string;
  dangerCount?: number;
}

export function MobileShell() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const online = useOnline();
  const pending = useOutbox((s) => s.pendingCount);
  const setQuickAddOpen = useUi((s) => s.setQuickAddOpen);
  const setPaletteOpen = useUi((s) => s.setPaletteOpen);

  const active = location.pathname.startsWith('/m/')
    ? location.pathname
    : '/calendar';

  const nav: NavItem[] = [
    { id: 'calendar', label: t('shell.nav.calendar'), icon: 'calendar', to: '/calendar' },
    { id: 'backlog', label: t('shell.nav.backlog'), icon: 'list', to: '/m/backlog' },
    { id: 'upcoming', label: t('shell.nav.upcoming'), icon: 'trending-up', to: '/m/upcoming' },
    { id: 'more', label: t('shell.nav.more'), icon: 'more-horizontal', to: '/m/more' },
  ];

  return (
    <div className="m-app">
      <div className="m-appbar">
        <span className="m-appbar__title">
          December <Icon name="chevron-down" />
        </span>
        <button className="btn btn--ghost btn--icon tip" aria-label={t('shell.today')} onClick={() => navigate({ to: '/calendar' })}>
          <Icon name="calendar" />
        </button>
        <button className="btn btn--ghost btn--icon tip" aria-label={t('shell.menu.shortcuts')} onClick={() => setPaletteOpen(true)}>
          <Icon name="columns" />
        </button>
        <button className="btn btn--ghost btn--icon tip" aria-label={t('shell.notifications')} onClick={() => {}}>
          <Icon name="bell" />
        </button>
      </div>

      <main className="m-content">
        <Outlet />
      </main>

      <Slot name="drawer" />

      <nav className="m-bottomnav">
        {nav.map((item) => (
          <button
            key={item.id}
            className={['m-nav__item', active === item.to && 'is-active'].filter(Boolean).join(' ')}
            onClick={() => navigate({ to: item.to })}
          >
            <span className="m-nav__icon">
              <Icon name={item.icon as never} />
              {item.dangerCount != null && (
                <span className="m-nav__badge">{item.dangerCount}</span>
              )}
            </span>
            {item.label}
          </button>
        ))}
        <button className="m-fab" aria-label={t('shell.quickAdd')} onClick={() => setQuickAddOpen(true)}>
          <Icon name="plus" />
        </button>
      </nav>

      {!online && (
        <div className="banner banner--warning" style={{ position: 'fixed', top: 56, left: 0, right: 0, zIndex: 25, borderRadius: 0 }}>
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