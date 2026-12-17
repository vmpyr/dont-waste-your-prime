// Mobile More tab: profile header, Spaces with eye toggles and weekly target
// progress, then the account rows (Reports · Settings · Admin · Notifications
// · Source code · Sign out). Mirrors the More screen design.
import { useMemo, type CSSProperties } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { SpaceDTO, SpaceTarget } from '@prime/contracts';
import { logout } from '@prime/contracts';
import { api } from '../../api/client.ts';
import { router } from '../../app/router.tsx';
import { useInstance, useMe, useSettings, useSpaces } from '../../hooks/useQueries.ts';
import { Icon } from '../../ui/index.ts';
import { clearSession } from '../auth/session.ts';
import { toggleSpaceVisibilityById } from '../sidebar/actions.ts';
import { weekStartOf } from '../sidebar/backlog.ts';
import { useTargets } from '../sidebar/useQueries.ts';
import { useNotificationsUi } from './notificationsUi.ts';
import { useUnreadNotifications } from './NotificationsSheet.tsx';
import type { IconName } from '../../ui/index.ts';

/** "9.5" / "20" hour labels for the target progress (1dp, no trailing zeros). */
function hourLabel(min: number): string {
  const h = min / 60;
  return Number.isInteger(h) ? String(h) : h.toFixed(1);
}

export default function MoreScreen() {
  const { t } = useTranslation('mobile');
  const navigate = useNavigate();
  const { data: meData } = useMe();
  const { data: instance } = useInstance();
  const { data: spaces } = useSpaces();
  const { data: settings } = useSettings();
  const unread = useUnreadNotifications();

  const isAdmin = meData?.user.role === 'admin';
  const initials = useMemo(() => {
    const name = meData?.user.name ?? '';
    return name
      .split(' ')
      .map((p) => p[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  }, [meData]);

  const tz = settings?.timezone ?? 'UTC';
  const weekStart = settings?.weekStart ?? 1;
  const week = useMemo(() => weekStartOf(Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString(), weekStart), [tz, weekStart]);
  const { data: targets } = useTargets(week);
  const targetBySpace = useMemo(() => new Map((targets?.spaces ?? []).map((s) => [s.spaceId, s])), [targets]);

  const signOut = async () => {
    try {
      await api(logout, { body: {} });
    } catch {
      /* session may already be gone */
    }
    clearSession();
    await router.invalidate();
    navigate({ to: '/login' });
  };

  const accountRows: Array<{
    icon: IconName;
    title: string;
    hint?: string;
    danger?: boolean;
    onClick: () => void;
  }> = [
    { icon: 'bar-chart', title: t('more.reports'), hint: t('more.reportsHint'), onClick: () => navigate({ to: '/reports' }) },
    { icon: 'settings', title: t('more.settings'), hint: t('more.settingsHint'), onClick: () => navigate({ to: '/settings/profile' }) },
    ...(isAdmin
      ? [{ icon: 'shield' as const, title: t('more.admin'), hint: t('more.adminHint'), onClick: () => navigate({ to: '/admin/users' }) }]
      : []),
    {
      icon: 'bell',
      title: t('more.notifications'),
      hint: t('more.notificationsHint', { count: unread }),
      onClick: () => useNotificationsUi.getState().setOpen(true),
    },
    ...(instance?.sourceUrl
      ? [{ icon: 'code' as const, title: t('more.source'), hint: t('more.sourceHint'), onClick: () => window.open(instance.sourceUrl as string, '_blank', 'noopener,noreferrer') }]
      : []),
    { icon: 'log-out', title: t('more.signout'), danger: true, onClick: () => void signOut() },
  ];

  const spaceRows = (spaces ?? [])
    .filter((s) => s.archivedAt == null)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <div className="mw-list">
      <div className="mw-profile">
        <span className="avatar avatar--lg" style={{ '--avatar-bg': meData?.user.avatarColor ?? 'var(--accent)' } as CSSProperties}>
          {initials || '?'}
        </span>
        <div style={{ minWidth: 0 }}>
          <div className="mw-profile__name">{meData?.user.name ?? ''}</div>
          <div className="mw-profile__sub">{instance?.name ?? ''}</div>
        </div>
        <button
          type="button"
          className="btn btn--ghost btn--icon btn--lg"
          style={{ marginLeft: 'auto' }}
          aria-label={t('more.editProfile')}
          onClick={() => navigate({ to: '/settings/profile' })}
        >
          <Icon name="edit" />
        </button>
      </div>

      <div className="mw-group">{t('more.spaces')}</div>
      {spaceRows.map((space) => (
        <SpaceRows key={space.id} space={space} target={targetBySpace.get(space.id)} />
      ))}

      <div className="mw-group">{t('more.account')}</div>
      {accountRows.map((row) => (
        <div key={row.title} role="button" tabIndex={0} className="mw-row" onClick={row.onClick}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              row.onClick();
            }
          }}
        >
          <span className="mw-row__dot">
            <Icon name={row.icon} className="i" />
          </span>
          <span className="mw-row__content">
            <span className="mw-row__title" style={row.danger ? { color: 'var(--danger)' } : undefined}>
              {row.title}
            </span>
            {row.hint && <span className="mw-row__meta">{row.hint}</span>}
          </span>
          {!row.danger && (
            <span className="mw-row__chev">
              <Icon name="chevron-right" />
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

function SpaceRows({ space, target }: { space: SpaceDTO; target: SpaceTarget | undefined }) {
  return (
    <>
      <SpaceRow space={space} target={target} />
      {space.projects.map((project) => (
        <div
          key={project.id}
          className={['mw-spacerow', 'mw-spacerow--project', `c-${space.color}`, `p-${project.color}`].filter(Boolean).join(' ')}
        >
          <span className="mw-spacerow__eye" style={{ visibility: 'hidden' }} />
          <span className="mw-pbar" />
          <span className="mw-spacerow__name">{project.name}</span>
        </div>
      ))}
    </>
  );
}

function SpaceRow({ space, target }: { space: SpaceDTO; target: SpaceTarget | undefined }) {
  const { t } = useTranslation('mobile');
  const hidden = !space.visible;

  return (
    <div className={['mw-spacerow', `c-${space.color}`, hidden && 'mw-spacerow--hidden'].filter(Boolean).join(' ')}>
      <button
        type="button"
        className="mw-spacerow__eye"
        aria-label={hidden ? t('more.show') : t('more.hide')}
        onClick={() => toggleSpaceVisibilityById(space.id)}
      >
        <Icon name={hidden ? 'eye-off' : 'eye'} />
      </button>
      <span className="mw-spacerow__swatch">
        <span className="swatch swatch--sm">
          <Icon name={space.icon as IconName} className="i" />
        </span>
      </span>
      <span className="mw-spacerow__name">{space.name}</span>
      {target && target.target != null && target.target > 0 && (
        <span className="mw-spacerow__target">
          <span className="tnum">{`${hourLabel(target.done)}/${hourLabel(target.target)}h`}</span>
          <span
            className="tprog"
            style={
              {
                '--done': `${Math.min(100, (target.done / target.target) * 100)}%`,
                '--planned': `${Math.min(100, (target.planned / target.target) * 100)}%`,
                '--tick': '100%',
              } as CSSProperties
            }
          >
            <span className="tprog__tick" />
            <span className="tprog__planned" />
            <span className="tprog__done" />
          </span>
        </span>
      )}
    </div>
  );
}
