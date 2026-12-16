// Mobile notifications sheet (bell): full-height list with read-all, per-row
// Done / Snooze / Start timer / Open actions — the variant of the desktop
// panel. Also exposes the shared unread-count query used by the app-bar badge.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  listNotifications,
  readAllNotifications,
  readNotification,
  snoozeNotification,
  type NotificationDTO,
} from '@prime/contracts';
import { api } from '../../api/client.ts';
import { router } from '../../app/router.tsx';
import { useMe } from '../../hooks/useQueries.ts';
import { useNow } from '../../hooks/useNow.ts';
import { formatRelative } from '@prime/core';
import { Icon, Sheet } from '../../ui/index.ts';
import { runAction } from '../completion/runAction.ts';
import { openCompletion } from '../completion/index.ts';
import { useNotificationsUi } from './notificationsUi.ts';

const PAGE_SIZE = 30;

/** Shared notifications query (first page feeds the app-bar unread badge). */
export function useNotificationsQuery() {
  return useInfiniteQuery({
    queryKey: ['notifications'],
    queryFn: ({ pageParam }) =>
      api(listNotifications, { query: { cursor: pageParam, limit: PAGE_SIZE } }).then((r) => r.data),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** Unread count across the loaded pages (bell badge). */
export function useUnreadNotifications(): number {
  const query = useNotificationsQuery();
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  return items.filter((n) => n.readAt == null).length;
}

export function NotificationsSheet() {
  const { t } = useTranslation('mobile');
  const open = useNotificationsUi((s) => s.open);
  const setOpen = useNotificationsUi((s) => s.setOpen);
  const queryClient = useQueryClient();
  const query = useNotificationsQuery();
  const { data: meData } = useMe();
  const tz = meData?.settings.timezone ?? 'UTC';
  const now = useNow(60_000);

  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const unread = items.filter((n) => n.readAt == null).length;

  const readAll = useMutation({
    mutationFn: () => api(readAllNotifications, { body: {} }).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  return (
    <Sheet open={open} onClose={() => setOpen(false)} title={t('notifications.title')} detent={92}>
      <div className="mw-list" style={{ flex: 1, minHeight: 0 }}>
        <button
          type="button"
          className="btn btn--ghost"
          style={{ color: 'var(--accent)', alignSelf: 'flex-end', margin: '4px 12px 0' }}
          disabled={unread === 0}
          onClick={() => readAll.mutate()}
        >
          {t('notifications.markAllRead')}
        </button>
        {query.isLoading && [0, 1, 2].map((i) => (
          <div key={i} className="mw-notif" aria-hidden="true">
            <span className="skeleton" style={{ width: 40, height: 40, borderRadius: '50%' }} />
            <span className="mw-notif__body">
              <span className="skeleton" style={{ height: 14, width: '70%' }} />
              <span className="skeleton" style={{ height: 12, width: '40%' }} />
            </span>
          </div>
        ))}

        {!query.isLoading && query.isError && <div className="banner banner--error">{t('notifications.error')}</div>}

        {!query.isLoading && !query.isError && items.length === 0 && (
          <div className="mw-emptycard">
            <span className="empty__icon">
              <Icon name="bell" className="i i-xl" />
            </span>
            <span className="mw-emptycard__title">{t('notifications.empty')}</span>
            <span className="mw-emptycard__hint">{t('notifications.emptyHint')}</span>
          </div>
        )}

        {!query.isLoading && !query.isError && items.map((n) => <NotificationRow key={n.id} n={n} tz={tz} now={now} />)}

        {(query.hasNextPage ?? false) && (
          <button type="button" className="nt-more" onClick={() => void query.fetchNextPage()}>
            {t('notifications.loadMore')}
          </button>
        )}

        <div style={{ padding: 16, textAlign: 'center' }}>
          <button
            type="button"
            className="btn btn--ghost"
            style={{ color: 'var(--accent)' }}
            onClick={() => {
              setOpen(false);
              router.navigate({ to: '/settings/reminders' });
            }}
          >
            {t('notifications.settings')}
          </button>
        </div>
      </div>
    </Sheet>
  );
}

function NotificationRow({ n, tz, now }: { n: NotificationDTO; tz: string; now: number }) {
  const { t } = useTranslation('mobile');
  const queryClient = useQueryClient();
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  const read = n.readAt != null;
  const isTask = n.itemKind === 'task' && n.itemId != null;
  const icon = n.kind === 'system' ? 'alert-triangle' : n.itemKind === 'event' ? 'calendar' : 'bell';

  const readMutation = useMutation({
    mutationFn: () => api(readNotification, { params: { id: n.id }, body: {} }).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const snoozeMutation = useMutation({
    mutationFn: (body: { preset?: '10m' | '1h' | 'tomorrow' }) =>
      api(snoozeNotification, { params: { id: n.id }, body }).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const openItem = () => {
    readMutation.mutate();
    router.navigate({
      to: '/calendar',
      search: { item: n.itemKind === 'event' ? `event:${n.itemId ?? ''}` : `task:${n.itemId ?? ''}` },
    });
  };

  const snoozePresets: Array<{ value: '10m' | '1h' | 'tomorrow'; key: string }> = [
    { value: '10m', key: 'notifications.snooze10m' },
    { value: '1h', key: 'notifications.snooze1h' },
    { value: 'tomorrow', key: 'notifications.snoozeTomorrow' },
  ];

  return (
    <div className="mw-notif">
      <span className="mw-notif__icon">
        <Icon name={icon} />
      </span>
      <span className="mw-notif__body">
        <span className="mw-notif__title">
          {n.title}
          {!read && <span className="mw-notif__unread" />}
        </span>
        <span className="mw-notif__ago">{formatRelative(n.createdAt, now, tz)}</span>
        {!read && (
          <span className="mw-notif__actions">
            {isTask && (
              <button type="button" onClick={() => { readMutation.mutate(); openCompletion(n.itemId as string); }}>
                {t('notifications.done')}
              </button>
            )}
            <button type="button" onClick={() => setSnoozeOpen((v) => !v)}>
              {t('notifications.snooze')} <Icon name="chevron-down" />
            </button>
            {isTask && (
              <button type="button" onClick={() => { readMutation.mutate(); runAction('startTimerAction', { body: { taskId: n.itemId } }); }}>
                {t('notifications.startTimer')}
              </button>
            )}
            <button type="button" onClick={openItem}>
              {t('notifications.open')}
            </button>
          </span>
        )}
        {snoozeOpen && !read && (
          <span className="menu mw-notif-snooze">
            {snoozePresets.map((p) => (
              <button
                key={p.value}
                type="button"
                className="menu__item"
                onClick={() => {
                  setSnoozeOpen(false);
                  snoozeMutation.mutate({ preset: p.value });
                  readMutation.mutate();
                }}
              >
                {t(p.key)}
              </button>
            ))}
          </span>
        )}
      </span>
    </div>
  );
}
