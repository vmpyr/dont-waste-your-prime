// Missed & rescheduled counts plus the missed item list.
import { useTranslation } from 'react-i18next';
import type { EpochMs, LocalDate, MissedItem, TimeZone } from '@prime/contracts';
import { formatDayLabel, formatTime } from '@prime/core/format';
import { Icon } from '../../../ui/index.ts';

function whenLabel(missedAt: EpochMs, tz: TimeZone, hour12: boolean): string {
  const zdt = Temporal.Instant.fromEpochMilliseconds(missedAt).toZonedDateTimeISO(tz);
  return `${formatDayLabel(zdt.toPlainDate().toString() as LocalDate)} ${formatTime(missedAt, tz, hour12)}`;
}

export function Missed({
  missedList,
  rescheduledCount,
  tz,
  hour12,
}: {
  missedList: MissedItem[];
  rescheduledCount: number;
  tz: TimeZone;
  hour12: boolean;
}) {
  const { t } = useTranslation('reports');
  return (
    <div className="rp-card">
      <div className="rp-card__head">
        <span className="rp-card__title">{t('missed.title')}</span>
        <span style={{ flex: 1 }} />
        <span className="rp-card__sub">{t('missed.sub')}</span>
      </div>
      <div className="rp-card__pad rp-miss">
        <div className="rp-miss__counts">
          <span className="rp-miss__count rp-miss__count--miss">
            <Icon name="alert-triangle" />
            {missedList.length}
            <small>{t('missed.missed')}</small>
          </span>
          <span className="rp-miss__count rp-miss__count--res">
            <Icon name="repeat" />
            {rescheduledCount}
            <small>{t('missed.rescheduled')}</small>
          </span>
        </div>
        <div className="rp-miss__list">
          {missedList.map((m) => (
            <span className="rp-miss__li" key={m.taskId}>
              <Icon name="alert-triangle" />
              <span>
                {m.title} <em>{t('missed.liTime', { when: whenLabel(m.missedAt, tz, hour12) })}</em>
              </span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
