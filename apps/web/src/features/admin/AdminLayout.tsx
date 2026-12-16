// Admin shell: settings nav with an Admin group (admins only).
import type { ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../ui/index.ts';
import '../settings/settings.css';

interface AdminLayoutProps {
  active: 'users' | 'instance';
  page: ReactNode;
}

export function AdminLayout({ active, page }: AdminLayoutProps) {
  const { t } = useTranslation('admin');
  const { t: ts } = useTranslation('settings');
  const navigate = useNavigate();

  const regular = [
    ['profile', 'nav.profile', '/settings/profile'],
    ['display', 'nav.display', '/settings/display'],
    ['scheduling', 'nav.scheduling', '/settings/scheduling'],
    ['breaks', 'nav.breaks', '/settings/breaks'],
    ['blocks', 'nav.blocks', '/settings/blocks'],
    ['reminders', 'nav.reminders', '/settings/reminders'],
    ['spaces', 'nav.spaces', '/settings/spaces'],
    ['integrations', 'nav.integrations', '/settings/integrations'],
    ['data', 'nav.dataPage', '/settings/data'],
  ] as const;

  return (
    <div className="st-wrap">
      <nav className="st-nav" aria-label="Admin sections">
        <button className="st-nav__back" onClick={() => navigate({ to: '/calendar' })}>
          <Icon name="chevron-left" />
          {ts('back')}
        </button>
        <div className="st-nav__group">{ts('nav.account')}</div>
        <button className="st-nav__item" onClick={() => navigate({ to: '/settings/profile' })}>
          {ts('nav.profile')}
        </button>
        <div className="st-nav__group">{ts('nav.calendar')}</div>
        {regular.slice(1, 5).map(([, key, to]) => (
          <button key={to} className="st-nav__item" onClick={() => navigate({ to })}>
            {ts(key)}
          </button>
        ))}
        <div className="st-nav__group">{ts('nav.notifications')}</div>
        <button className="st-nav__item" onClick={() => navigate({ to: '/settings/reminders' })}>
          {ts('nav.reminders')}
        </button>
        <div className="st-nav__group">{ts('nav.data')}</div>
        {regular.slice(6).map(([, key, to]) => (
          <button key={to} className="st-nav__item" onClick={() => navigate({ to })}>
            {ts(key)}
          </button>
        ))}
        <div className="st-nav__group">{ts('nav.admin')}</div>
        <button
          className={['st-nav__item', active === 'users' && 'is-active'].filter(Boolean).join(' ')}
          onClick={() => navigate({ to: '/admin/users' })}
        >
          {t('nav.users')}
        </button>
        <button
          className={['st-nav__item', active === 'instance' && 'is-active'].filter(Boolean).join(' ')}
          onClick={() => navigate({ to: '/admin/instance' })}
        >
          {t('nav.instance')}
        </button>
      </nav>
      <div className="st-content">
        <div className="st-content__inner">{page}</div>
      </div>
    </div>
  );
}