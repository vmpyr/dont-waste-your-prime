// Upcoming tab: the next N logical days (settings.upcomingDays) grouped by
// day header; each day lists tasks, events and reminder rows chronologically.
// Empty days are omitted. Clicking a row jumps the calendar to that item.
import { useMemo } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type {
  EventInstanceDTO,
  SpaceDTO,
  TaskDTO,
  UpcomingDayDTO,
  UpcomingReminderDTO,
  ViewKind,
} from '@prime/contracts';
import { formatDayLabel, formatTime } from '@prime/core';
import { useSettings, useSpaces } from '../../hooks/useQueries.ts';
import { useNow } from '../../hooks/useNow.ts';
import { EmptyState, Icon } from '../../ui/index.ts';
import { blockColorProps, colorProps } from '../../lib/color.ts';
import { colorsFor } from '../calendar/data.ts';
import { inVisibleSpace } from './backlog.ts';
import { openCompletionGuarded } from './guards.ts';
import { reopenTaskWithUndo } from '../completion/reopen.ts';
import { useUnscheduledTasks, useUpcoming } from './useQueries.ts';

const VIEWS: ViewKind[] = ['day', 'week', 'month', 'agenda'];

type UpRow =
  | { kind: 'task'; task: TaskDTO; time: number }
  | { kind: 'event'; event: EventInstanceDTO; time: number }
  | { kind: 'reminder'; reminder: UpcomingReminderDTO; time: number };

/** Today's group only lists items that haven't started yet (the calendar
 * already covers what's past); other days show everything. */
function dayRows(day: UpcomingDayDTO, spaces: SpaceDTO[] | undefined, now: number, isToday: boolean): UpRow[] {
  const rows: UpRow[] = [
    ...day.tasks
      .filter((task) => inVisibleSpace(task.spaceId, task.projectId, spaces))
      .map((task) => ({ kind: 'task' as const, task, time: task.startAt ?? Number.MAX_SAFE_INTEGER })),
    ...day.events
      .filter((event) => inVisibleSpace(event.spaceId, event.projectId, spaces))
      .map((event) => ({ kind: 'event' as const, event, time: event.startAt })),
    ...day.reminders.map((reminder) => ({ kind: 'reminder' as const, reminder, time: reminder.fireAt })),
  ];
  const upcoming = isToday ? rows.filter((row) => row.time > now) : rows;
  return upcoming.sort((a, b) => a.time - b.time);
}

export function UpcomingPanel() {
  const { t } = useTranslation('sidebar');
  const { data: settings } = useSettings();
  const { data: spaces } = useSpaces();
  const { data: unscheduled } = useUnscheduledTasks();
  const days = settings?.upcomingDays ?? 7;
  const tz = settings?.timezone ?? 'UTC';
  const hour12 = settings?.hour12 ?? false;
  const now = useNow(60_000);
  const { data, isLoading, isError, refetch } = useUpcoming(days);

  const dayList = useMemo(() => data?.days ?? [], [data]);

  // Filter reminders through the item's space (best-effort: unknown items stay).
  const visibleReminderIds = useMemo(() => {
    const out = new Set<string>();
    for (const day of dayList) {
      for (const reminder of day.reminders) {
        const found =
          day.tasks.find((task) => task.id === reminder.itemId) ??
          day.events.find((event) => event.key === reminder.itemId || event.eventId === reminder.itemId) ??
          unscheduled?.find((task) => task.id === reminder.itemId);
        if (!found) {
          out.add(reminder.id);
          continue;
        }
        if ('spaceId' in found && inVisibleSpace(found.spaceId, found.projectId, spaces)) out.add(reminder.id);
      }
    }
    return out;
  }, [dayList, spaces, unscheduled]);

  const today = useMemo(
    () => Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString(),
    [tz],
  );

  const daysWithRows = useMemo(
    () =>
      dayList
        .map((day) => ({
          date: day.date,
          rows: dayRows(day, spaces, now, day.date === today).filter(
            (row) => row.kind !== 'reminder' || visibleReminderIds.has(row.reminder.id),
          ),
        }))
        .filter((day) => day.rows.length > 0),
    [dayList, spaces, visibleReminderIds, now, today],
  );

  if (isLoading) {
    return (
      <div className="sb-skel-list" aria-hidden="true">
        <span className="skeleton sb-skel__group" />
        <div className="sb-skel">
          <span className="skeleton sb-skel__dot" />
          <span className="sb-skel__lines">
            <span className="skeleton sb-skel__title" />
          </span>
        </div>
        <div className="sb-skel">
          <span className="skeleton sb-skel__dot" />
          <span className="sb-skel__lines">
            <span className="skeleton sb-skel__title" />
          </span>
        </div>
      </div>
    );
  }

  if (isError && !data) {
    return (
      <div className="banner banner--error sb-banner">
        <Icon name="alert-circle" />
        <div className="banner__body">
          <span className="banner__title">{t('error')}</span>
          <div className="banner__actions">
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => void refetch()}>
              {t('retry')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (daysWithRows.length === 0) {
    return <EmptyState icon="calendar" title={t('empty.upcomingTitle', { days })} hint={t('empty.upcomingHint')} />;
  }

  return (
    <>
      {daysWithRows.map((day, index) => (
        <UpcomingDayGroup key={day.date} date={day.date} index={index} rows={day.rows} spaces={spaces} tz={tz} hour12={hour12} />
      ))}
    </>
  );
}

function UpcomingDayGroup({
  date,
  index,
  rows,
  spaces,
  tz,
  hour12,
}: {
  date: string;
  index: number;
  rows: UpRow[];
  spaces: SpaceDTO[] | undefined;
  tz: string;
  hour12: boolean;
}) {
  const { t } = useTranslation('sidebar');
  const title = index === 0 ? t('upcoming.today') : index === 1 ? t('upcoming.tomorrow') : formatDayLabel(date);

  return (
    <>
      <div className="sb-up-group">
        {title}
        {index < 2 && <small>{formatDayLabel(date)}</small>}
      </div>
      {rows.map((row) => {
        if (row.kind === 'task') {
          return <UpcomingTaskRow key={row.task.id} date={date} task={row.task} spaces={spaces} tz={tz} hour12={hour12} />;
        }
        if (row.kind === 'event') {
          return <UpcomingEventRow key={row.event.key} date={date} event={row.event} spaces={spaces} tz={tz} hour12={hour12} />;
        }
        return <UpcomingReminderRow key={row.reminder.id} date={date} reminder={row.reminder} />;
      })}
    </>
  );
}

function UpcomingTaskRow({
  date,
  task,
  spaces,
  tz,
  hour12,
}: {
  date: string;
  task: TaskDTO;
  spaces: SpaceDTO[] | undefined;
  tz: string;
  hour12: boolean;
}) {
  const { t } = useTranslation('sidebar');
  const navigate = useNavigate();
  const location = useLocation();
  const { color, projectColor } = colorsFor(spaces, task.spaceId, task.projectId);
  const cp = blockColorProps(color, projectColor);
  const search = (location.search ?? {}) as { view?: string };
  const view = VIEWS.includes(search.view as ViewKind) ? (search.view as ViewKind) : undefined;
  const open = () =>
    navigate({ to: '/calendar', search: { date, item: `task:${task.id}`, ...(view ? { view } : {}) } });
  return (
    <div
      role="button"
      tabIndex={0}
      className={['sb-up-row', cp.className].filter(Boolean).join(' ')}
      style={cp.style}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      }}
    >
      <span className="sb-up-time">{task.startAt != null ? formatTime(task.startAt, tz, hour12) : ''}</span>
      <span className="sb-up-dot">
        <span className={['dot', projectColor ? 'dot--project' : ''].filter(Boolean).join(' ')} />
      </span>
      <span className="sb-up-title">{task.title}</span>
      <button
        type="button"
        className={['checkbox', 'sb-up-type', 'sb-up-check', task.status === 'done' && 'is-checked']
          .filter(Boolean)
          .join(' ')}
        aria-label={t('overdue.done')}
        onClick={(e) => {
          e.stopPropagation();
          if (task.status === 'done' || task.status === 'skipped') {
            reopenTaskWithUndo(task.id, task);
          } else {
            void openCompletionGuarded(task.id, e.currentTarget);
          }
        }}
      >
        <span className="checkbox__box">
          <Icon name="check" />
        </span>
      </button>
    </div>
  );
}

function UpcomingEventRow({
  date,
  event,
  spaces,
  tz,
  hour12,
}: {
  date: string;
  event: EventInstanceDTO;
  spaces: SpaceDTO[] | undefined;
  tz: string;
  hour12: boolean;
}) {
  const { t } = useTranslation('sidebar');
  const navigate = useNavigate();
  const location = useLocation();
  const { color } = colorsFor(spaces, event.spaceId, event.projectId);
  const cp = colorProps(color);
  const search = (location.search ?? {}) as { view?: string };
  const view = VIEWS.includes(search.view as ViewKind) ? (search.view as ViewKind) : undefined;
  const open = () =>
    navigate({ to: '/calendar', search: { date, item: `event:${event.key}`, ...(view ? { view } : {}) } });
  return (
    <div
      role="button"
      tabIndex={0}
      className={['sb-up-row', 'sb-up-row--event', cp.className].filter(Boolean).join(' ')}
      style={cp.style}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      }}
    >
      <span className="sb-up-time">{event.allDay ? t('upcoming.allday') : formatTime(event.startAt, tz, hour12)}</span>
      <span className="sb-up-dot">
        <span className="dot" />
      </span>
      <span className="sb-up-title">{event.sinceLabel ?? event.title}</span>
      <Icon name="calendar" className="sb-up-type" />
    </div>
  );
}

function UpcomingReminderRow({ date, reminder }: { date: string; reminder: UpcomingReminderDTO }) {
  const { t } = useTranslation('sidebar');
  const navigate = useNavigate();
  const open = () => navigate({ to: '/calendar', search: { date } });
  const dueDay = Temporal.PlainDate.from(date).dayOfWeek;
  return (
    <div
      role="button"
      tabIndex={0}
      className="sb-up-row"
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      }}
    >
      <span className="sb-up-time" />
      <span className="sb-up-dot">
        <span className="dot" />
      </span>
      <span className="sb-up-title">{t('upcoming.reminder', { title: reminder.title })}</span>
      <span className="sb-up-meta">{t('upcoming.due', { day: t(`days.${dueDay}`) })}</span>
      <Icon name="bell" className="sb-up-type" />
    </div>
  );
}
