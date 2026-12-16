// Day-summary rail: planned/done totals, today's items,
// next up. Wrapped in a CalSummary to preserve the layout.
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDuration, formatTime } from '@prime/core';
import type { TimeZone } from '@prime/contracts';
import type { DayModel } from '../data.ts';

interface Props {
  day: DayModel | undefined;
  now: number;
  tz: TimeZone;
  hour12: boolean;
  onOpenItem: (type: 'task' | 'event', id: string) => void;
}

export function DaySummaryRail({ day, now, tz, hour12, onOpenItem }: Props) {
  const { t } = useTranslation('calendar');
  const items = useMemo(() => {
    if (!day) return [];
    return day.blocks
      .filter((b) => !b.hidden)
      .map((b) => ({
        type: b.item.type,
        id: b.item.id,
        title: b.item.title,
        from: b.from,
        color: b.item.color,
        done: b.item.status === 'done' || b.item.status === 'skipped',
      }))
      .sort((a, b) => a.from - b.from);
  }, [day]);

  if (!day) return <aside className="cal-summary" />;

  const planned = day.blocks
    .filter((b) => !b.hidden && b.item.status !== 'done' && b.item.status !== 'skipped')
    .reduce((sum, b) => sum + (b.to - b.from) / 60000, 0);
  const done = day.blocks
    .filter((b) => !b.hidden && b.item.status === 'done')
    .reduce(
      (sum, b) =>
        sum +
        (b.item.actual
          ? (b.item.actual.end - b.item.actual.start) / 60000
          : (b.to - b.from) / 60000),
      0,
    );
  const percent = planned > 0 ? Math.round((done / planned) * 100) : 0;
  const nextUp = items.find((i) => !i.done && i.from > now);

  return (
    <aside className="cal-summary" aria-label={t('summary.title', { day: day.date })}>
      <div className="cal-summary__head">
        <span className="cal-summary__title">{t('summary.title', { day: formatDay(day) })}</span>
        {day.isToday && <span className="cal-summary__today">{t('summary.today')}</span>}
      </div>
      <div className="cal-summary__block">
        <div className="cal-summary__label">
          <span>{t('summary.planned')}</span>
          <b>{formatDuration(planned)}</b>
        </div>
        <div className="cal-summary__label" style={{ marginTop: 6 }}>
          <span>{t('summary.done')}</span>
          <b>{formatDuration(done)}</b>
        </div>
        {planned > 0 && (
          <>
            <div className="cal-prog">
              <div className="cal-prog__done" style={{ width: `${Math.min(100, percent)}%` }} />
            </div>
            <div className="cal-summary__sub">
              {t('summary.progress', {
                percent,
                track: percent >= 34 ? t('summary.onTrack') : t('summary.behind'),
              })}
            </div>
          </>
        )}
      </div>
      <div className="cal-summary__block">
        <div className="cal-summary__label" style={{ marginBottom: 4 }}>
          <span>{t('summary.items')}</span>
          <span>{items.length}</span>
        </div>
        {items.slice(0, 12).map((item) => (
          <button
            key={`${item.type}-${item.id}`}
            type="button"
            className={['cal-item', item.done && 'is-done'].filter(Boolean).join(' ')}
            onClick={() => onOpenItem(item.type, item.id)}
          >
            <span className={`dot c-${item.color}`} />
            <span className="cal-item__title">{item.title}</span>
            <span className="cal-item__time">{formatTime(item.from, tz, hour12)}</span>
          </button>
        ))}
      </div>
      {nextUp && (
        <div className="cal-nextup">
          <span className="cal-nextup__label">{t('summary.nextUp')}</span>
          <button
            type="button"
            className="cal-nextup__row"
            onClick={() => onOpenItem(nextUp.type, nextUp.id)}
          >
            <span className="cal-nextup__title">{nextUp.title}</span>
            <span className="cal-nextup__time">{formatTime(nextUp.from, tz, hour12)}</span>
          </button>
        </div>
      )}
    </aside>
  );
}

function formatDay(day: DayModel): string {
  return Temporal.PlainDate.from(day.date).toLocaleString('en', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}
