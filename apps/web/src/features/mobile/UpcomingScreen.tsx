// Mobile Upcoming tab: segmented [Upcoming | Overdue]. The Upcoming segment
// lists the next N logical days grouped by day; the Overdue segment mirrors
// the desktop groups (Missed · Deadline passed · Routines) with always-visible
// row actions (Done… · Reschedule · Skip).
import { useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { EventInstanceDTO, LocalDate, SpaceDTO, TaskDTO, UpcomingDayDTO, UpcomingReminderDTO } from '@prime/contracts';
import { formatDayLabel, formatDuration, formatTime } from '@prime/core';
import { useSettings, useSpaces } from '../../hooks/useQueries.ts';
import { useNow } from '../../hooks/useNow.ts';
import { Icon, PriorityFlag } from '../../ui/index.ts';
import { blockColorProps, colorProps } from '../../lib/color.ts';
import { colorsFor, useResolvedWeekStart } from '../calendar/data.ts';
import { openCompletion, openSkip, reopenTaskWithUndo } from '../completion/index.ts';
import { openSuggest } from '../suggest/index.ts';
import { inVisibleSpace } from '../sidebar/backlog.ts';
import { autoSkipRemaining, classifyOverdue, groupOverdue } from '../sidebar/overdue.ts';
import { timeMeta, weekdayName } from '../sidebar/labels.ts';
import { useOverdueTasks, useUnscheduledTasks, useUpcoming } from '../sidebar/useQueries.ts';

type UpRow =
  | { kind: 'task'; task: TaskDTO; time: number }
  | { kind: 'event'; event: EventInstanceDTO; time: number }
  | { kind: 'reminder'; reminder: UpcomingReminderDTO; time: number };

/** Today's group only lists items that haven't started yet. */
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

export default function UpcomingScreen() {
  const { t } = useTranslation('mobile');
  const [segment, setSegment] = useState<'upcoming' | 'overdue'>('upcoming');
  const { data: spaces } = useSpaces();
  const { data: overdue } = useOverdueTasks();

  const overdueCount = (overdue ?? []).filter((task) => inVisibleSpace(task.spaceId, task.projectId, spaces)).length;

  return (
    <>
      <div style={{ padding: '6px 16px', background: 'var(--surface)', borderBottom: '1px solid var(--border)' }}>
        <div className="segmented" style={{ width: '100%' }}>
          <button
            type="button"
            className={['segmented__item', segment === 'upcoming' && 'is-active'].filter(Boolean).join(' ')}
            style={{ flex: 1, height: 40, fontSize: 14 }}
            onClick={() => setSegment('upcoming')}
          >
            {t('upcoming.segmentUpcoming')}
          </button>
          <button
            type="button"
            className={['segmented__item', segment === 'overdue' && 'is-active'].filter(Boolean).join(' ')}
            style={{ flex: 1, height: 40, fontSize: 14 }}
            onClick={() => setSegment('overdue')}
          >
            {t('upcoming.segmentOverdue')}
            {overdueCount > 0 && <span className="badge badge--count badge--danger">{overdueCount}</span>}
          </button>
        </div>
      </div>
      {segment === 'upcoming' ? <UpcomingList /> : <OverdueList />}
    </>
  );
}

function UpcomingList() {
  const { t } = useTranslation('mobile');
  const { data: settings } = useSettings();
  const { data: spaces } = useSpaces();
  const { data: unscheduled } = useUnscheduledTasks();
  const days = settings?.upcomingDays ?? 7;
  const tz = settings?.timezone ?? 'UTC';
  const hour12 = settings?.hour12 ?? false;
  const now = useNow(60_000);
  const { data, isLoading, isError, refetch } = useUpcoming(days);

  const dayList = useMemo(() => data?.days ?? [], [data]);

  // Filter reminders through the item's space (unknown items stay visible).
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

  const today = useMemo(() => Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString(), [tz]);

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
      <div className="mw-list">
        <div className="skeleton" style={{ height: 12, width: '30%', margin: '14px 16px 6px' }} />
        {[0, 1, 2].map((i) => (
          <div key={i} className="mw-row" aria-hidden="true">
            <span className="skeleton" style={{ width: 12, height: 12, borderRadius: '50%', alignSelf: 'flex-start', marginTop: 14 }} />
            <span className="mw-row__content">
              <span className="skeleton" style={{ height: 14, width: '70%' }} />
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (isError && !data) {
    return (
      <div className="mw-list">
        <div className="banner banner--error" style={{ margin: 12 }}>
          <Icon name="alert-circle" />
          <div className="banner__body">
            <span className="banner__title">{t('backlog.error')}</span>
            <div className="banner__actions">
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => void refetch()}>
                {t('backlog.retry')}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (daysWithRows.length === 0) {
    return (
      <div className="mw-list">
        <div className="mw-emptycard">
          <span className="empty__icon">
            <Icon name="calendar" className="i i-xl" />
          </span>
          <span className="mw-emptycard__title">{t('upcoming.emptyTitle', { days })}</span>
          <span className="mw-emptycard__hint">{t('upcoming.emptyHint')}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="mw-list">
      {daysWithRows.map((day, index) => (
        <UpcomingDayGroup key={day.date} date={day.date} index={index} rows={day.rows} spaces={spaces} tz={tz} hour12={hour12} />
      ))}
    </div>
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
  date: LocalDate;
  index: number;
  rows: UpRow[];
  spaces: SpaceDTO[] | undefined;
  tz: string;
  hour12: boolean;
}) {
  const { t } = useTranslation('mobile');
  const title = index === 0 ? t('upcoming.today') : index === 1 ? t('upcoming.tomorrow') : formatDayLabel(date);
  return (
    <>
      <div className="mw-group">{title}</div>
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
  date: LocalDate;
  task: TaskDTO;
  spaces: SpaceDTO[] | undefined;
  tz: string;
  hour12: boolean;
}) {
  const { t } = useTranslation('mobile');
  const navigate = useNavigate();
  const { color, projectColor } = colorsFor(spaces, task.spaceId, task.projectId);
  const cp = blockColorProps(color, projectColor);
  const open = () => navigate({ to: '/calendar', search: { date, item: `task:${task.id}` } });
  const meta =
    task.status === 'in_progress'
      ? `${t('upcoming.inProgress')} · ${formatDuration(task.estimateMin)}`
      : formatDuration(task.estimateMin);
  return (
    <div
      role="button"
      tabIndex={0}
      className={['mw-row', cp.className].filter(Boolean).join(' ')}
      style={cp.style}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      }}
    >
      <span className="mw-row__time">{task.startAt != null ? formatTime(task.startAt, tz, hour12) : ''}</span>
      <span className="mw-row__dot">
        <span className={['dot', projectColor ? 'dot--project' : ''].filter(Boolean).join(' ')} />
      </span>
      <span className="mw-row__content">
        <span className="mw-row__title">{task.title}</span>
        <span className="mw-row__meta">{meta}</span>
      </span>
      <button
        type="button"
        className={['mw-up-check', task.status === 'done' && 'is-checked'].filter(Boolean).join(' ')}
        aria-label={t('upcoming.done')}
        onClick={(e) => {
          e.stopPropagation();
          if (task.status === 'done' || task.status === 'skipped') {
            reopenTaskWithUndo(task.id, task);
          } else {
            openCompletion(task.id);
          }
        }}
      >
        <span className="checkbox">
          <span className="checkbox__box">
            <Icon name="check" />
          </span>
        </span>
      </button>
      <span className="mw-row__chev">
        <Icon name="chevron-right" />
      </span>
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
  date: LocalDate;
  event: EventInstanceDTO;
  spaces: SpaceDTO[] | undefined;
  tz: string;
  hour12: boolean;
}) {
  const { t } = useTranslation('mobile');
  const navigate = useNavigate();
  const { color } = colorsFor(spaces, event.spaceId, event.projectId);
  const cp = colorProps(color);
  const open = () => navigate({ to: '/calendar', search: { date, item: `event:${event.key}` } });
  const durationMin = Math.max(1, Math.round((event.endAt - event.startAt) / 60000));
  const meta = event.allDay ? undefined : t('upcoming.eventMeta', { duration: formatDuration(durationMin) });
  return (
    <div
      role="button"
      tabIndex={0}
      className={['mw-row', cp.className].filter(Boolean).join(' ')}
      style={cp.style}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      }}
    >
      <span className="mw-row__time">{event.allDay ? t('upcoming.allday') : formatTime(event.startAt, tz, hour12)}</span>
      <span className="mw-row__dot">
        <span className="dot" />
      </span>
      <span className="mw-row__content">
        <span className="mw-row__title">{event.sinceLabel ?? event.title}</span>
        {meta && <span className="mw-row__meta">{meta}</span>}
      </span>
      <span className="mw-row__chev">
        <Icon name="chevron-right" />
      </span>
    </div>
  );
}

function UpcomingReminderRow({ date, reminder }: { date: LocalDate; reminder: UpcomingReminderDTO }) {
  const { t } = useTranslation('mobile');
  const navigate = useNavigate();
  const open = () => navigate({ to: '/calendar', search: { date } });
  const dueDay = Temporal.PlainDate.from(date).dayOfWeek;
  return (
    <div
      role="button"
      tabIndex={0}
      className="mw-row"
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      }}
    >
      <span className="mw-row__time" />
      <span className="mw-row__dot">
        <span className="dot" />
      </span>
      <span className="mw-row__content">
        <span className="mw-row__title">{t('upcoming.reminder', { title: reminder.title })}</span>
        <span className="mw-row__meta">{t('upcoming.due', { day: t(`weekday.${dueDay}`) })}</span>
      </span>
      <span className="mw-row__chev">
        <Icon name="bell" />
      </span>
    </div>
  );
}

function OverdueList() {
  const { t } = useTranslation('mobile');
  const { data, isLoading, isError, refetch } = useOverdueTasks();
  const { data: spaces } = useSpaces();
  const { data: settings } = useSettings();
  const tz = settings?.timezone ?? 'UTC';
  const hour12 = settings?.hour12 ?? false;
  const weekStart = useResolvedWeekStart();
  const now = useNow(60_000);

  const visible = useMemo(() => (data ?? []).filter((task) => inVisibleSpace(task.spaceId, task.projectId, spaces)), [data, spaces]);
  const groups = useMemo(() => groupOverdue(visible), [visible]);

  const GROUPS: Array<{ key: 'missed' | 'deadline' | 'routine'; labelKey: string }> = [
    { key: 'missed', labelKey: 'upcoming.missed' },
    { key: 'deadline', labelKey: 'upcoming.deadline' },
    { key: 'routine', labelKey: 'upcoming.routines' },
  ];

  if (isLoading) {
    return (
      <div className="mw-list">
        {[0, 1, 2].map((i) => (
          <div key={i} className="mw-row" aria-hidden="true">
            <span className="skeleton" style={{ width: 12, height: 12, borderRadius: '50%', alignSelf: 'flex-start', marginTop: 14 }} />
            <span className="mw-row__content">
              <span className="skeleton" style={{ height: 14, width: '70%' }} />
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (isError && !data) {
    return (
      <div className="mw-list">
        <div className="banner banner--error" style={{ margin: 12 }}>
          <Icon name="alert-circle" />
          <div className="banner__body">
            <span className="banner__title">{t('backlog.error')}</span>
            <div className="banner__actions">
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => void refetch()}>
                {t('backlog.retry')}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (visible.length === 0) {
    return (
      <div className="mw-list">
        <div className="mw-emptycard">
          <span className="empty__icon">
            <Icon name="check-circle" className="i i-xl" />
          </span>
          <span className="mw-emptycard__title">{t('upcoming.overdueEmptyTitle')}</span>
          <span className="mw-emptycard__hint">{t('upcoming.overdueEmptyHint')}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="mw-list">
      {GROUPS.map(({ key, labelKey }) =>
        groups[key].length === 0 ? null : (
          <div key={key}>
            <div className="mw-group">{t(labelKey)}</div>
            {groups[key].map((task) => (
              <OverdueRow key={task.id} task={task} spaces={spaces} now={now} tz={tz} hour12={hour12} weekStart={weekStart} />
            ))}
          </div>
        ),
      )}
    </div>
  );
}

function OverdueRow({
  task,
  spaces,
  now,
  tz,
  hour12,
  weekStart,
}: {
  task: TaskDTO;
  spaces: SpaceDTO[] | undefined;
  now: number;
  tz: string;
  hour12: boolean;
  weekStart: number;
}) {
  const { t } = useTranslation('mobile');
  // Sidebar namespace for weekday names inside the shared label helpers.
  const { t: ts } = useTranslation('sidebar');
  const { color } = colorsFor(spaces, task.spaceId, task.projectId);
  const cp = colorProps(color);
  const group = classifyOverdue(task);

  const meta = (() => {
    if (group === 'deadline') {
      const date = task.deadlineAt != null ? Temporal.Instant.fromEpochMilliseconds(task.deadlineAt).toZonedDateTimeISO(tz).toPlainDate() : null;
      const day = date ? `${weekdayName(date.toString(), ts)} ${date.day}` : '';
      return { text: t('upcoming.due', { day }), pill: null };
    }
    const pill =
      task.routineId != null && task.autoSkipAt != null && task.autoSkipAt > now ? autoSkipLabel(task.autoSkipAt, now, ts) : null;
    return {
      text: timeMeta(task.startAt, task.estimateMin, tz, hour12, weekStart, now, ts),
      pill,
    };
  })();

  return (
    <div>
      <div className={['mw-row', cp.className].filter(Boolean).join(' ')} style={cp.style}>
        <span className="mw-row__time">{group === 'deadline' ? '—' : task.startAt != null ? formatTime(task.startAt, tz, hour12) : ''}</span>
        <span className="mw-row__dot">
          <span className="dot" />
        </span>
        <span className="mw-row__content">
          <span className="mw-row__title">{task.title}</span>
          <span className="mw-row__meta">
            <span>{meta.text}</span>
            {group === 'deadline' && <PriorityFlag priority={task.priority} />}
            {meta.pill && (
              <span className="mw-pill-keep">
                <Icon name="clock" />
                {meta.pill}
              </span>
            )}
          </span>
        </span>
      </div>
      <div className="mw-row-actions">
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => openCompletion(task.id)}>
          {t('upcoming.done')}
        </button>
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => void openSuggest(task.id)}>
          {t('upcoming.reschedule')}
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => openSkip(task.id)}>
          {t('upcoming.skip')}
        </button>
      </div>
    </div>
  );
}

/** "Auto-skips in 16h" / "Auto-skips in 45m" — rounded down. */
function autoSkipLabel(autoSkipAt: number, now: number, t: TFunction): string {
  const { hours, minutes } = autoSkipRemaining(autoSkipAt, now);
  if (hours >= 1) return t('upcoming.autoSkipsInH', { hours });
  return t('upcoming.autoSkipsInM', { minutes: Math.max(1, minutes) });
}
