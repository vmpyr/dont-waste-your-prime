// Mini-month: 7-column grid with the current-week band, today accent and item
// dots (visible spaces only). Prev/next month nav; clicking a day jumps the
// calendar to that date. Collapsible via the chevron in the header.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { CalendarResponse, LocalDate, TimeZone, ViewKind } from '@prime/contracts';
import { addDays } from '@prime/core';
import { useCalendarRange, useResolvedWeekStart, visibleResponse } from '../calendar/data.ts';
import { useSettings, useSpaces } from '../../hooks/useQueries.ts';
import { useBreakpoint } from '../../hooks/useBreakpoint.ts';
import { Icon } from '../../ui/index.ts';
import { weekStartOf } from './backlog.ts';
import { localDateOf } from './labels.ts';

const VIEWS: ViewKind[] = ['day', 'week', 'month', 'agenda'];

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
  const location = useLocation();
  const breakpoint = useBreakpoint();
  const { data: settings } = useSettings();
  const { data: spaces } = useSpaces();
  const tz = settings?.timezone ?? 'UTC';
  const weekStart = useResolvedWeekStart();

  const today = useMemo(() => Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString(), [tz]);
  const [month, setMonth] = useState<LocalDate>(() =>
    Temporal.Now.zonedDateTimeISO(tz).toPlainDate().with({ day: 1 }).toString(),
  );
  const [collapsed, setCollapsed] = useState(false);

  // Active view/date come from the URL so highlighting and day-click navigation
  // match the calendar's actual state instead of guessing from `today`.
  const search = (location.search ?? {}) as { view?: string; date?: string };
  const activeView: ViewKind =
    (VIEWS.includes(search.view as ViewKind) ? (search.view as ViewKind) : undefined) ??
    (breakpoint === 'mobile'
      ? (settings?.defaultViewMobile ?? 'day')
      : (settings?.defaultViewDesktop ?? 'week'));
  const activeDate = (search.date as LocalDate | undefined) ?? today;

  // Follow external date changes (calendar nav) into that month while letting
  // the prev/next buttons browse independently.
  const prevActiveMonth = useRef(activeDate.slice(0, 7));
  useEffect(() => {
    const activeMonth = activeDate.slice(0, 7);
    if (prevActiveMonth.current !== activeMonth) {
      prevActiveMonth.current = activeMonth;
      setMonth(Temporal.PlainDate.from(activeDate).with({ day: 1 }).toString() as LocalDate);
    }
  }, [activeDate]);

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

  // The active week's dates (band highlight), anchored to the URL's date.
  const weekDates = useMemo(() => {
    const start = weekStartOf(activeDate, weekStart);
    return new Set(Array.from({ length: 7 }, (_, i) => addDays(start, i)));
  }, [activeDate, weekStart]);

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
                  activeView === 'week' && weekDates.has(date) && 'is-between',
                  activeView !== 'week' &&
                    date === activeDate &&
                    date !== today &&
                    'sb-mm-selected',
                  date === today && 'is-today',
                  dots.has(date) && 'sb-mm-has',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => navigate({ to: '/calendar', search: { view: activeView, date } })}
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
