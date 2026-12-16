// Headline KPI cards: completion, actual vs planned, Δ vs prev, outcomes.
import { useTranslation } from 'react-i18next';
import type { ReportHeadline } from '@prime/contracts';
import { formatDuration } from '@prime/core/format';
import { useBreakpoint } from '../../../hooks/useBreakpoint.ts';
import { Icon } from '../../../ui/index.ts';
import { pct } from '../format.ts';

/** "▲ 14 pts" / "▼ 18 pts" / "—" for a whole-point delta. */
export function DeltaLabel({ delta }: { delta: number | null }) {
  const { t } = useTranslation('reports');
  if (delta == null) {
    return <span className="rp-delta rp-delta--na">{t('deltaNa')}</span>;
  }
  if (delta > 0) {
    return <span className="rp-delta rp-delta--up">{t('deltaUp', { n: delta })}</span>;
  }
  return <span className="rp-delta rp-delta--down">{t('deltaDown', { n: Math.abs(delta) })}</span>;
}

/** Whole-point completion delta (headline.deltaPts is a 0..1 fraction). */
export function headlineDeltaPts(deltaPts: number | null): number | null {
  if (deltaPts == null) return null;
  return Math.round(deltaPts * 100);
}

export function Headline({ headline, generatedLabel }: { headline: ReportHeadline; generatedLabel?: string }) {
  const { t } = useTranslation('reports');
  const actualRatio = headline.plannedMin > 0 ? headline.actualMin / headline.plannedMin : 0;
  const delta = headlineDeltaPts(headline.deltaPts);
  const c = headline.counts;
  const breakpoint = useBreakpoint();

  return (
    <div className="rp-card">
      <div className="rp-card__head">
        <span className="rp-card__title">{t('headline.title')}</span>
        <span style={{ flex: 1 }} />
        {generatedLabel && <span className="rp-card__sub">{t('generatedAtSub', { time: generatedLabel })}</span>}
      </div>
      <div className="rp-card__pad">
        <div className={['rp-kpis', breakpoint === 'mobile' && 'rp-kpis--mob'].filter(Boolean).join(' ')}>
          <div className="rp-kpi">
            <div className="rp-kpi__label">{t('headline.completion')}</div>
            <div className="rp-kpi__value rp-kpi__value--big">{pct(headline.completionTime)}</div>
            <div className="rp-kpi__sub">{t('headline.byCount', { pct: pct(headline.completionCount) })}</div>
          </div>
          <div className="rp-kpi">
            <div className="rp-kpi__label">{t('headline.actualVsPlanned')}</div>
            <div className="rp-kpi__value">{formatDuration(headline.actualMin)}</div>
            <div className="rp-kpi__sub">{t('headline.ofPlanned', { value: formatDuration(headline.plannedMin) })}</div>
            <div className="rp-kpi__bar">
              <span style={{ width: `${Math.min(1, actualRatio) * 100}%` }} />
            </div>
          </div>
          <div className="rp-kpi">
            <div className="rp-kpi__label">{t('headline.vsPreviousWeek')}</div>
            <div className="rp-kpi__value">
              <DeltaLabel delta={delta} />
            </div>
          </div>
          <div className="rp-kpi">
            <div className="rp-kpi__label">{t('headline.outcomes')}</div>
            <div className="rp-kpi__outcomes">
              <span className="rp-kpi__outcome rp-kpi__outcome--done">
                <Icon name="check" />
                {c.done}
                <small>{t('headline.done')}</small>
              </span>
              <span className="rp-kpi__outcome rp-kpi__outcome--skip">
                <Icon name="minus" />
                {c.skipped}
                <small>{t('headline.skipped')}</small>
              </span>
              <span className="rp-kpi__outcome rp-kpi__outcome--miss">
                <Icon name="alert-triangle" />
                {c.missed}
                <small>{t('headline.missed')}</small>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
