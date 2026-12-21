// Notifications panel: bell with unread badge, list (paginated),
// read/read-all, snooze menu, actions; clicking a row opens the item (URL item=).
import { useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  listNotifications,
  readAllNotifications,
  readNotification,
  snoozeNotification,
  type NotificationDTO,
} from '@prime/contracts';
import { formatTime } from '@prime/core/format';
import { api } from '../../api/client.ts';
import { router } from '../../app/router.tsx';
import { useMe } from '../../hooks/useQueries.ts';
import { EmptyState, Icon, IconButton, Popover, PopoverCloseContext } from '../../ui/index.ts';
import { runAction } from '../completion/runAction.ts';
import { openCompletion } from '../completion/store.ts';
import { startTimerAction } from '../timer/actions.ts';

const PAGE_SIZE = 30;

export function NotificationsPanel() {
  const { t } = useTranslation('notifications');
  const queryClient = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: ['notifications'],
    queryFn: ({ pageParam }) =>
      api(listNotifications, {
        query: { cursor: pageParam, limit: PAGE_SIZE },
      }).then((r) => r.data),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const unread = items.filter((n) => n.readAt == null).length;

  const readAll = useMutation({
    mutationFn: () => api(readAllNotifications, { body: {} }).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  return (
    <Popover
      placement="bottom-end"
      trigger={
        <button className="btn btn--ghost btn--icon" style={{ position: 'relative' }} aria-label={t('bell')}>
          <Icon name="bell" />
          {unread > 0 && (
            <span className="badge badge--count badge--danger" style={{ position: 'absolute', top: 1, right: 0 }}>
              {unread}
            </span>
          )}
        </button>
      }
      content={
        <PanelBody
          items={items}
          isLoading={query.isLoading}
          isError={query.isError}
          hasNext={query.hasNextPage ?? false}
          onLoadMore={() => void query.fetchNextPage()}
          onReadAll={() => readAll.mutate()}
          readAllDisabled={unread === 0}
        />
      }
    />
  );
}

function PanelBody({
  items,
  isLoading,
  isError,
  hasNext,
  onLoadMore,
  onReadAll,
  readAllDisabled,
}: {
  items: NotificationDTO[];
  isLoading: boolean;
  isError: boolean;
  hasNext: boolean;
  onLoadMore: () => void;
  onReadAll: () => void;
  readAllDisabled: boolean;
}) {
  const { t } = useTranslation('notifications');
  const { data: meData } = useMe();
  const closePopover = useContext(PopoverCloseContext);
  const tz = meData?.settings.timezone ?? 'UTC';

  return (
    <div className="nt-pop">
      <div className="nt-pop__head">
        <span className="nt-pop__title">{t('title')}</span>
        <button type="button" className="btn btn--ghost btn--sm" disabled={readAllDisabled} onClick={onReadAll}>
          {t('markAllRead')}
        </button>
      </div>

      <div className="nt-pop__body">
        {isLoading && [0, 1, 2].map((i) => (
          <div key={i} className="nt-row">
            <div className="skeleton" style={{ height: 40, width: '100%' }} />
          </div>
        ))}

        {!isLoading && isError && <div className="nt-error">{t('error')}</div>}

        {!isLoading && !isError && items.length === 0 && (
          <EmptyState icon="bell" title={t('empty')} hint={t('emptyHint')} />
        )}

        {!isLoading && !isError && items.map((n) => <NotificationRow key={n.id} n={n} tz={tz} />)}

        {hasNext && (
          <button type="button" className="nt-more" onClick={onLoadMore}>
            {t('loadMore')}
          </button>
        )}
      </div>

      <div className="nt-pop__foot">
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() => {
            closePopover?.();
            router.navigate({ to: '/settings/reminders' });
          }}
        >
          {t('settings')}
        </button>
      </div>
    </div>
  );
}

function NotificationRow({ n, tz }: { n: NotificationDTO; tz: string }) {
  const { t } = useTranslation('notifications');
  const queryClient = useQueryClient();
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const read = n.readAt != null;

  const readMutation = useMutation({
    mutationFn: () => api(readNotification, { params: { id: n.id }, body: {} }).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const snoozeMutation = useMutation({
    mutationFn: (body: { preset?: '10m' | '1h' | 'tomorrow'; until?: number }) =>
      api(snoozeNotification, { params: { id: n.id }, body }).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const isTask = n.itemKind === 'task' && n.itemId != null;
  const icon = n.kind === 'system' ? 'alert-triangle': n.itemKind === 'event' ? 'calendar': 'bell';

  const open = () => {
    readMutation.mutate();
    router.navigate({
      to: '/calendar',
      search: { item: n.itemKind === 'event' ? `event:${n.itemId ?? ''}`: `task:${n.itemId ?? ''}` },
    });
  };

  const done = () => {
    if (!isTask) return;
    readMutation.mutate();
    openCompletion(n.itemId as string);
  };

  const startTimer = () => {
    if (!isTask || n.itemId == null) return;
    readMutation.mutate();
    runAction(startTimerAction, { body: { taskId: n.itemId } });
  };

  const onSnoozePick = (value: string) => {
    setSnoozeOpen(false);
    if (value === 'custom') {
      setCustomOpen(true);
    } else if (value !== '') {
      snoozeMutation.mutate({ preset: value as '10m' | '1h' | 'tomorrow' });
      readMutation.mutate();
    }
  };

  const onCustomUntil = (localDatetime: string) => {
    const until = parseLocalDatetime(localDatetime, tz);
    if (until == null) return;
    setCustomOpen(false);
    snoozeMutation.mutate({ until });
    readMutation.mutate();
  };

  return (
    <div className={['nt-row', read && 'is-read'].filter(Boolean).join(' ')}>
      <span
        className={[
          'nt-row__icon',
          icon === 'alert-triangle' ? 'nt-row__icon--alert': icon === 'calendar' ? 'nt-row__icon--cal': '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <Icon name={icon} />
      </span>
      <div className="nt-row__body">
        <div className="nt-row__title">{n.title}</div>
        <div className="nt-row__sub">
          {formatTime(n.createdAt, tz)} · {n.body}
        </div>
        {!read && (
          <div className="nt-row__actions">
            {isTask && (
              <button type="button" className="nt-row__btn" onClick={done}>
                {t('done')}
              </button>
            )}
            <button type="button" className="nt-row__btn" onClick={() => setSnoozeOpen((v) => !v)}>
              {t('snooze')} <Icon name="chevron-down" />
            </button>
            {isTask && (
              <button type="button" className="nt-row__btn" onClick={startTimer}>
                {t('startTimer')}
              </button>
            )}
            <button type="button" className="nt-row__btn" onClick={open}>
              {t('open')}
            </button>
          </div>
        )}
        {snoozeOpen && !read && <SnoozeMenu onPick={onSnoozePick} />}
        {customOpen && !read && (
          <div className="nt-custom">
            <input
              type="datetime-local"
              defaultValue={formatLocalNow(tz)}
              aria-label={t('customUntil')}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onCustomUntil((e.target as HTMLInputElement).value);
              }}
            />
            <IconButton
              icon="check"
              size="sm"
              label={t('setSnooze')}
              onClick={() => {
                const input = document.querySelector<HTMLInputElement>('.nt-custom input');
                if (input) onCustomUntil(input.value);
              }}
            />
          </div>
        )}
      </div>
      {!read && <span className="nt-row__dot" />}
    </div>
  );
}

function SnoozeMenu({ onPick }: { onPick: (value: string) => void }) {
  const { t } = useTranslation('notifications');
  const presets = [
    { value: '10m', key: 'snooze10m' },
    { value: '1h', key: 'snooze1h' },
    { value: 'tomorrow', key: 'snoozeTomorrow' },
    { value: 'custom', key: 'snoozeCustom' },
  ];
  return (
    <div className="menu nt-snooze-menu">
      {presets.map((p) => (
        <button key={p.value} type="button" className="menu__item" onClick={() => onPick(p.value)}>
          <Icon name={p.value === 'tomorrow' ? 'sun': p.value === 'custom' ? 'more-horizontal': 'clock'} />
          {t(`${p.key}`)}
        </button>
      ))}
    </div>
  );
}

/** epoch ms for a `YYYY-MM-DDTHH:MM` datetime-local value in the user's tz. */
function parseLocalDatetime(value: string, tz: string): number | null {
  const m = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}$/.exec(value);
  if (!m) return null;
  return Temporal.PlainDateTime.from(value).toZonedDateTime(tz, { disambiguation: 'compatible' }).epochMilliseconds;
}

function formatLocalNow(tz: string): string {
  const zdt = Temporal.Now.zonedDateTimeISO(tz);
  return `${zdt.toPlainDate().toString()}T${zdt.toPlainTime().toString().slice(0, 5)}`;
}
