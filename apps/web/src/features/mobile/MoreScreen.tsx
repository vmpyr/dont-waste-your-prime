// Mobile More tab: profile header, Spaces with eye toggles and weekly target
// progress, then the account rows (Reports · Settings · Admin · Notifications
// · Source code · Sign out). Mirrors the More screen design.
import { useMemo, type CSSProperties } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { SpaceDTO, SpaceTarget } from '@prime/contracts';
import { formatDuration } from '@prime/core';
import { logout } from '@prime/contracts';
import { api } from '../../api/client.ts';
import { blockColorProps, colorProps } from '../../lib/color.ts';
import { router } from '../../app/router.tsx';
import { useInstance, useMe, useSettings, useSpaces } from '../../hooks/useQueries.ts';
import { Icon, Tooltip } from '../../ui/index.ts';
import type { IconName } from '../../ui/index.ts';
import { clearSession } from '../auth/session.ts';
import { useResolvedWeekStart } from '../calendar/data.ts';
import { toggleSpaceVisibilityById } from '../sidebar/actions.ts';
import { weekStartOf } from '../sidebar/backlog.ts';
import { useTargets } from '../sidebar/useQueries.ts';
import { useNotificationsUi } from './notificationsUi.ts';
import { useUnreadNotifications } from './NotificationsSheet.tsx';

// Progress ring geometry (viewBox 20×20, stroke 2.5).
const RING_R = 7.5;
const RING_C = 2 * Math.PI * RING_R;

function pct(done: number, target: number): number {
  return target > 0 ? Math.min(100, Math.round((done / target) * 100)) : 0;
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
  const weekStart = useResolvedWeekStart();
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
  const avatarCp = colorProps(meData?.user.avatarColor ?? 'indigo');

  return (
    <div className="mw-list">
      <div className="mw-profile">
        <span
          className={['avatar', 'avatar--lg', avatarCp.className].join(' ')}
          style={{ '--avatar-bg': 'var(--c)', ...avatarCp.style } as CSSProperties}
        >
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
      {space.projects.map((project) => {
        const cp = blockColorProps(space.color, project.color);
        return (
          <div
            key={project.id}
            className={['mw-spacerow', 'mw-spacerow--project', cp.className]
              .filter(Boolean)
              .join(' ')}
            style={cp.style}
          >
            <span className="mw-pbar" />
            <span className="mw-spacerow__name">{project.name}</span>
          </div>
        );
      })}
    </>
  );
}

function SpaceRow({ space, target }: { space: SpaceDTO; target: SpaceTarget | undefined }) {
  const { t } = useTranslation('mobile');
  const { t: ts } = useTranslation('sidebar');
  const hidden = !space.visible;
  const goalTarget = target?.target ?? 0;
  const done = target?.done ?? 0;
  const planned = target?.planned ?? 0;
  const donePct = pct(done, goalTarget);
  const plannedPct = pct(planned, goalTarget);
  const tooltipLabel = ts('spaces.targetTooltip', {
    done: formatDuration(done),
    planned: formatDuration(planned),
    target: formatDuration(goalTarget),
  });
  const cp = colorProps(space.color);

  return (
    <div
      className={['mw-spacerow', cp.className, hidden && 'mw-spacerow--hidden']
        .filter(Boolean)
        .join(' ')}
      style={cp.style}
    >
      <span className="mw-spacerow__swatch">
        <span className="swatch swatch--sm">
          <Icon name={space.icon as IconName} className="i" />
        </span>
      </span>
      <span className="mw-spacerow__name">{space.name}</span>
      {target && target.target != null && (
        <Tooltip label={tooltipLabel} delay={100} placement="top" openOnClick>
          {/* Focusable non-interactive indicator: Tab exposes the target tooltip. */}
          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
          <span className="mw-tprog-ring" role="img" tabIndex={0} aria-label={tooltipLabel}>
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <circle className="mw-tprog-ring__track" cx="10" cy="10" r={RING_R} />
              {plannedPct > donePct && (
                <circle
                  className="mw-tprog-ring__planned"
                  cx="10"
                  cy="10"
                  r={RING_R}
                  strokeDasharray={RING_C}
                  strokeDashoffset={RING_C * (1 - plannedPct / 100)}
                  transform="rotate(-90 10 10)"
                />
              )}
              {donePct > 0 && (
                <circle
                  className="mw-tprog-ring__done"
                  cx="10"
                  cy="10"
                  r={RING_R}
                  strokeDasharray={RING_C}
                  strokeDashoffset={RING_C * (1 - donePct / 100)}
                  transform="rotate(-90 10 10)"
                />
              )}
            </svg>
          </span>
        </Tooltip>
      )}
      <button
        type="button"
        className="mw-spacerow__eye"
        aria-label={hidden ? t('more.show') : t('more.hide')}
        onClick={() => toggleSpaceVisibilityById(space.id)}
      >
        <Icon name={hidden ? 'eye-off' : 'eye'} />
      </button>
    </div>
  );
}
