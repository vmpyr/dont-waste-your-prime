// Settings shell: 220px section nav + 680px content column.
// Sections come from the `/settings/$section` route param.
import type { ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useMe, useSettings } from '../../hooks/useQueries.ts';
import { Button, Icon, Skeleton } from '../../ui/index.ts';
import { ShortcutsSheet } from './ShortcutsSheet.tsx';
import './settings.css';

export type SettingsSection =
  | 'profile'
  | 'display'
  | 'scheduling'
  | 'breaks'
  | 'blocks'
  | 'reminders'
  | 'spaces'
  | 'integrations'
  | 'data';

export const SETTINGS_SECTIONS: SettingsSection[] = [
  'profile',
  'display',
  'scheduling',
  'breaks',
  'blocks',
  'reminders',
  'spaces',
  'integrations',
  'data',
];

export const SECTION_GROUPS: { group: string; sections: SettingsSection[] }[] = [
  { group: 'nav.account', sections: ['profile'] },
  { group: 'nav.calendar', sections: ['display', 'scheduling', 'breaks', 'blocks'] },
  { group: 'nav.notifications', sections: ['reminders'] },
  { group: 'nav.data', sections: ['spaces', 'integrations', 'data'] },
];

interface SettingsLayoutProps {
  section: SettingsSection;
  page: ReactNode;
}

export function SettingsLayout({ section, page }: SettingsLayoutProps) {
  const { t } = useTranslation('settings');
  const { t: ta } = useTranslation('admin');
  const navigate = useNavigate();
  const { data: settings, isLoading, refetch } = useSettings();
  const { data: me } = useMe();
  const isAdmin = me?.user.role === 'admin';

  const nav = (
    <nav className="st-nav" aria-label="Settings sections">
      <button className="st-nav__back" onClick={() => navigate({ to: '/calendar' })}>
        <Icon name="chevron-left" />
        {t('back')}
      </button>
      {SECTION_GROUPS.map((g) => (
        <div key={g.group}>
          <div className="st-nav__group">{t(g.group)}</div>
          {g.sections.map((s) => (
            <button
              key={s}
              className={['st-nav__item', s === section && 'is-active'].filter(Boolean).join(' ')}
              onClick={() => navigate({ to: '/settings/$section', params: { section: s } })}
            >
              {t(`nav.${s}`)}
            </button>
          ))}
        </div>
      ))}
      {isAdmin && (
        <div>
          <div className="st-nav__group">{t('nav.admin')}</div>
          <button className="st-nav__item" onClick={() => navigate({ to: '/admin/users' })}>
            {ta('nav.users')}
          </button>
          <button className="st-nav__item" onClick={() => navigate({ to: '/admin/instance' })}>
            {ta('nav.instance')}
          </button>
        </div>
      )}
    </nav>
  );

  let content: ReactNode;
  if (isLoading) {
    content = (
      <div className="st-content">
        <div className="st-content__inner">
          <Skeleton style={{ height: 24, width: 180, display: 'block' }} />
          <div style={{ marginTop: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Skeleton style={{ height: 48, width: '100%' }} />
            <Skeleton style={{ height: 48, width: '100%' }} />
            <Skeleton style={{ height: 48, width: '100%' }} />
          </div>
        </div>
      </div>
    );
  } else if (!settings) {
    content = (
      <div className="st-content">
        <div className="st-content__inner">
          <div className="banner banner--error">
            <Icon name="alert-circle" />
            <div className="banner__body">
              {t('errorTitle')} · {t('errorHint')}
              <div className="banner__actions">
                <Button variant="ghost" size="sm" onClick={() => void refetch()}>
                  {t('retry')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  } else {
    content = (
      <div className="st-content">
        <div className="st-content__inner">{page}</div>
      </div>
    );
  }

  return (
    <div className="st-wrap">
      {nav}
      {content}
      <ShortcutsSheet />
    </div>
  );
}
