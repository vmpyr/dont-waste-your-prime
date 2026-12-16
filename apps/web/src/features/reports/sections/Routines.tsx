// Routine adherence bars with current/best streaks.
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { ReportRoutine } from '@prime/contracts';
import { pct } from '../format.ts';

export function Routines({ routines }: { routines: ReportRoutine[] }) {
  const { t } = useTranslation('reports');
  if (routines.length === 0) return null;
  return (
    <div className="rp-card">
      <div className="rp-card__head">
        <span className="rp-card__title">{t('routines.title')}</span>
        <span style={{ flex: 1 }} />
        <span className="rp-card__sub">{t('routines.sub')}</span>
      </div>
      <div className="rp-adv">
        <div className="rp-adv__head">
          <span>{t('routines.routine')}</span>
          <span>{t('routines.adherence')}</span>
          <span style={{ textAlign: 'right' }}>{t('bySpace.pct')}</span>
          <span>{t('routines.currentStreak')}</span>
          <span>{t('routines.best')}</span>
        </div>
        {routines.map((rt) => (
          <div className="rp-adv__row" key={rt.routineId}>
            <div className="rp-adv__name">
              <span className="dot" />
              <span>{rt.title}</span>
            </div>
            <div className="rp-adv__bar">
              <span className="rp-adv__fill" style={{ '--w': `${(rt.adherence ?? 0) * 100}%` } as CSSProperties} />
            </div>
            <span className="rp-adv__pct">{pct(rt.adherence)}</span>
            <span className="rp-adv__meta">{t('routines.inARow', { n: rt.currentStreak })}</span>
            <span className="rp-adv__meta">{t('routines.bestN', { n: rt.bestStreak })}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
