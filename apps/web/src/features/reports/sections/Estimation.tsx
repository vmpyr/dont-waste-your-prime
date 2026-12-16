// Estimation accuracy: bucket histogram + most under/overestimated lists.
import { useTranslation } from 'react-i18next';
import type { EstimationItem, WeeklyReportData } from '@prime/contracts';
import { formatDuration } from '@prime/core/format';
import { Icon } from '../../../ui/index.ts';

const TARGET_BUCKET = '0.8-1.2';

function Histogram({ buckets }: { buckets: WeeklyReportData['estimation']['buckets'] }) {
  const max = Math.max(...buckets.map((b) => b.count), 1);
  return (
    <div className="rp-hist" role="img">
      {buckets.map((b) => (
        <div
          key={b.label}
          className={['rp-hist__col', b.label === TARGET_BUCKET && 'rp-hist__col--target'].filter(Boolean).join(' ')}
        >
          <span className="rp-hist__count">{b.count}</span>
          <span className="rp-hist__bar" style={{ height: `${(b.count / max) * 100}%` }} />
          <span className="rp-hist__label">{b.label.replace(/-/g, '–')}</span>
        </div>
      ))}
    </div>
  );
}

function EstList({
  title,
  icon,
  items,
  tone,
}: {
  title: string;
  icon: 'trending-up' | 'trending-down';
  items: EstimationItem[];
  tone: 'under' | 'over';
}) {
  const { t } = useTranslation('reports');
  if (items.length === 0) return null;
  return (
    <div className={`rp-est__list rp-est__list--${tone}`}>
      <div className="rp-est__list-head">
        <Icon name={icon} />
        {title}
      </div>
      {items.map((item) => (
        <div key={item.taskId}>
          <div className="rp-est__item">
            <span className="rp-est__item-name">{item.title}</span>
            <span className="rp-est__item-ratio">{t('estimation.ratio', { ratio: item.ratio.toFixed(2) })}</span>
          </div>
          <span className="rp-est__item-sub">
            {t('estimation.plannedToActual', {
              planned: formatDuration(item.plannedMin),
              actual: formatDuration(item.actualMin),
            })}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Estimation({ estimation }: { estimation: WeeklyReportData['estimation'] }) {
  const { t } = useTranslation('reports');
  const total = estimation.buckets.reduce((s, b) => s + b.count, 0);
  return (
    <div className="rp-card">
      <div className="rp-card__head">
        <span className="rp-card__title">{t('estimation.title')}</span>
        <span style={{ flex: 1 }} />
        <span className="rp-card__sub">{t('estimation.sub', { count: total })}</span>
      </div>
      <div className="rp-card__pad rp-est">
        <div>
          <Histogram buckets={estimation.buckets} />
          <p style={{ fontSize: 'var(--fs-11)', color: 'var(--text-3)', marginTop: 8 }}>{t('estimation.onTargetNote')}</p>
        </div>
        <div className="rp-est__lists">
          <EstList
            title={t('estimation.mostUnderestimated')}
            icon="trending-up"
            items={estimation.topUnder}
            tone="under"
          />
          <EstList
            title={t('estimation.mostOverestimated')}
            icon="trending-down"
            items={estimation.topOver}
            tone="over"
          />
        </div>
      </div>
    </div>
  );
}
