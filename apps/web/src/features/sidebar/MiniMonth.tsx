// Mini-month: 7-column grid with the current-week band, today accent and item
// dots (visible spaces only). Prev/next month nav; clicking a day jumps the
// calendar to that date. Collapsible via the chevron in the header.
import { useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { CalendarResponse, LocalDate, TimeZone } from '@prime/contracts';
import { addDays } from '@prime/core';
import { useCalendarRange, visibleResponse } from '../calendar/data.ts';
import { useSettings, useSpaces } from '../../hooks/useQueries.ts';
import { Icon } from '../../ui/index.ts';
import { weekStartOf } from './backlog.ts';
import { localDateOf } from './labels.ts';

/** Local dates (in `tz`) that carry a task/event/deadline marker. */
function datesWithItems(data: CalendarResponse, tz: TimeZone): Set<LocalDate> {
  const out = new Set<LocalDate>();
  const dateOf = (t: number) => localDateOf(t, tz);
  for (const task of data.tasks) {
    if (task.startAt != null) out.add(dateOf(task.startAt));
    else if (task.deadlineAt != null) out.add(dateOf(task.deadlineAt));
  }
  for (const event of data.eventInstances) out.add(dateOf(event.startAt));
  return out;
}

export function MiniMonth() {
  const { t } = useTranslation('sidebar');
  const navigate = useNavigate();
  const { data: settings } = useSettings();
  const { data: spaces } = useSpaces();
  const tz = settings?.timezone ?? 'UTC';
  const weekStart = settings?.weekStart ?? 1;

  const today = useMemo(() => Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString(), [tz]);
  const [month, setMonth] = useState<LocalDate>(() =>
    Temporal.Now.zonedDateTimeISO(tz).toPlainDate().with({ day: 1 }).toString(),
  );
  const [collapsed, setCollapsed] = useState(false);

  const from = month;
  const to = Temporal.PlainDate.from(month).add({ months: 1 }).subtract({ days: 1 }).toString() as LocalDate;
  const query = useCalendarRange(from, to);
  const visible = useMemo(() => visibleResponse(query.data, spaces), [query.data, spaces]);
  const dots = useMemo(() => datesWithItems(visible, tz), [visible, tz]);

  const monthLabel = useMemo(() => {
    const d = Temporal.PlainDate.from(month);
    const fmt = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' });
    return fmt.format(new Date(Date.UTC(d.year, d.month - 1, 1)));
  }, [month]);

  // Leading empty cells for the weekday offset, then one cell per day.
  const cells = useMemo(() => {
    const first = Temporal.PlainDate.from(month);
    const offset = (first.dayOfWeek - weekStart + 7) % 7;
    const out: Array<LocalDate | null> = Array.from({ length: offset }, () => null);
    for (let i = 0; i < first.daysInMonth; i++) out.push(addDays(month, i));
    return out;
  }, [month, weekStart]);

  // The current week's dates (band highlight).
  const weekDates = useMemo(() => {
    const start = weekStartOf(today, weekStart);
    return new Set(Array.from({ length: 7 }, (_, i) => addDays(start, i)));
  }, [today, weekStart]);

  return (
    <div className="mini-month">
      <div className="mini-month__head">
        <span className="sb-mm-title">
          <button
            type="button"
            className="sb-mm-toggle"
            aria-label={collapsed ? t('miniMonth.expand') : t('miniMonth.collapse')}
            onClick={() => setCollapsed((c) => !c)}
          >
            <Icon name={collapsed ? 'chevron-right' : 'chevron-down'} />
          </button>
          <span>{monthLabel}</span>
        </span>
        <span className="mini-month__nav">
          <button
            type="button"
            aria-label={t('miniMonth.prev')}
            onClick={() => setMonth(Temporal.PlainDate.from(month).add({ months: -1 }).toString() as LocalDate)}
          >
            <Icon name="chevron-left" />
          </button>
          <button
            type="button"
            aria-label={t('miniMonth.next')}
            onClick={() => setMonth(Temporal.PlainDate.from(month).add({ months: 1 }).toString() as LocalDate)}
          >
            <Icon name="chevron-right" />
          </button>
        </span>
      </div>
      {!collapsed && (
        <div className="mini-month__grid">
          {cells.map((date, i) =>
            date == null ? (
              <span key={`empty-${i}`} className="mini-month__day" />
            ) : (
              <button
                key={date}
                type="button"
                className={[
                  'mini-month__day',
                  weekDates.has(date) && 'is-between',
                  date === today && 'is-today',
                  dots.has(date) && 'sb-mm-has',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => navigate({ to: '/calendar', search: { date } })}
              >
                {Temporal.PlainDate.from(date).day}
                {dots.has(date) && <span className="sb-mm-dot" />}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
