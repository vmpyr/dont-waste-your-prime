// 7×24 completed-minutes heatmap limited to day-zone hours (07–23).
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { HEAT_HOURS, heatLevel, heatRows } from '../format.ts';

const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const pad = (h: number): string => String(h).padStart(2, '0');

export function HeatmapCard({ heatmap }: { heatmap: readonly number[] }) {
  const { t } = useTranslation('reports');
  const rows = heatRows(heatmap);
  return (
    <div className="rp-card">
      <div className="rp-card__head">
        <span className="rp-card__title">{t('heatmap.title')}</span>
        <span style={{ flex: 1 }} />
        <span className="rp-card__sub">{t('heatmap.sub')}</span>
      </div>
      <div className="rp-card__pad">
        <div className="rp-heat-scroll">
          <div className="rp-heat">
            <span className="rp-heat__day" />
            {HEAT_HOURS.map((h) => (
              <span className="rp-heat__hour" key={h}>
                {pad(h)}
              </span>
            ))}
            {rows.map((row, r) => {
              const dayLabel = t(`days.${DAY_KEYS[r]}`);
              return (
                <Fragment key={r}>
                  <span className="rp-heat__day">{dayLabel}</span>
                  {row.map((min, c) => {
                    const level = heatLevel(min);
                    if (level === 0) {
                      return (
                        <span className="rp-heat__cell" key={c}>
                          ·
                        </span>
                      );
                    }
                    return (
                      <span
                        className={`rp-heat__cell rp-heat--l${level}`}
                        key={c}
                        title={t('heatmap.cellTitle', { day: dayLabel, hour: HEAT_HOURS[c], min })}
                      >
                        {min}
                      </span>
                    );
                  })}
                </Fragment>
              );
            })}
          </div>
        </div>
        <div className="rp-heat__legend">
          <span>{t('heatmap.legendTitle')}</span>
          <span className="rp-heat__sw" style={{ background: 'var(--surface-2)', color: 'var(--text-3)' }}>
            {t('heatmap.l0')}
          </span>
          <span className="rp-heat__sw rp-heat--l2">{t('heatmap.l2')}</span>
          <span className="rp-heat__sw rp-heat--l3">{t('heatmap.l3')}</span>
          <span className="rp-heat__sw rp-heat--l4">{t('heatmap.l4')}</span>
          <span className="rp-heat__sw rp-heat--l5">{t('heatmap.l5')}</span>
        </div>
      </div>
    </div>
  );
}
