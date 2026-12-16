// Three stacked bars (Early / Late / Skipped) with reason segments + legend.
import { useTranslation } from 'react-i18next';
import type { ReportReflections } from '@prime/contracts';

const EARLY_ORDER = ['productive', 'overestimated', 'cut_short'] as const;
const LATE_ORDER = ['underestimated', 'distracted', 'scope_grew'] as const;
const SKIP_ORDER = ['no_time', 'deprioritized', 'forgot', 'not_needed', 'no_reason'] as const;

function segClass(reason: string): string {
  switch (reason) {
    case 'productive': return 'rp-seg--productive';
    case 'overestimated': return 'rp-seg--overestimated';
    case 'cut_short': return 'rp-seg--cutshort';
    case 'underestimated': return 'rp-seg--underestimated';
    case 'distracted': return 'rp-seg--distracted';
    case 'scope_grew': return 'rp-seg--scopegrew';
    case 'no_time': return 'rp-seg--notime';
    case 'deprioritized': return 'rp-seg--deprioritized';
    case 'forgot': return 'rp-seg--forgot';
    case 'not_needed': return 'rp-seg--notneeded';
    case 'no_reason': return 'rp-seg--noreason';
  }
  return '';
}

/** One stacked bar; segments are ordered reasons with counts > 0. */
function ReflBar({
  label,
  counts,
  order,
}: {
  label: string;
  counts: Record<string, number>;
  order: readonly string[];
}) {
  const total = order.reduce((s, r) => s + (counts[r] ?? 0), 0);
  if (total === 0) {
    return (
      <div className="rp-refl__row">
        <span className="rp-refl__label">{label}</span>
        <div className="rp-refl__bar" />
      </div>
    );
  }
  return (
    <div className="rp-refl__row">
      <span className="rp-refl__label">{label}</span>
      <div className="rp-refl__bar">
        {order
          .filter((r) => (counts[r] ?? 0) > 0)
          .map((r) => (
            <span key={r} className={`rp-refl__seg ${segClass(r)}`} style={{ width: `${((counts[r] ?? 0) / total) * 100}%` }}>
              {counts[r]}
            </span>
          ))}
      </div>
    </div>
  );
}

function LegendGroup({
  label,
  counts,
  order,
}: {
  label: string;
  counts: Record<string, number>;
  order: readonly string[];
}) {
  const { t } = useTranslation('reports');
  return (
    <div className="rp-refl__group">
      <span className="rp-refl__group-label">{label}</span>
      {order
        .filter((r) => (counts[r] ?? 0) > 0)
        .map((r) => (
          <span className="rp-refl__lg" key={r}>
            <span className={`rp-refl__sw ${segClass(r)}`} />
            {t(`reasons.${r}`)} {counts[r]}
          </span>
        ))}
    </div>
  );
}

export function Reflections({ reflections }: { reflections: ReportReflections }) {
  const { t } = useTranslation('reports');
  const hasAny = [reflections.early, reflections.late, reflections.skipped].some((g) => Object.keys(g).length > 0);
  if (!hasAny) return null;

  return (
    <div className="rp-card">
      <div className="rp-card__head">
        <span className="rp-card__title">{t('reflections.title')}</span>
        <span style={{ flex: 1 }} />
        <span className="rp-card__sub">{t('reflections.sub')}</span>
      </div>
      <div className="rp-card__pad">
        <div className="rp-refl">
          <ReflBar label={t('reflections.early')} counts={reflections.early} order={EARLY_ORDER} />
          <ReflBar label={t('reflections.late')} counts={reflections.late} order={LATE_ORDER} />
          <ReflBar label={t('reflections.skipped')} counts={reflections.skipped} order={SKIP_ORDER} />
          <div className="rp-refl__legends">
            <LegendGroup label={t('reflections.early')} counts={reflections.early} order={EARLY_ORDER} />
            <LegendGroup label={t('reflections.late')} counts={reflections.late} order={LATE_ORDER} />
            <LegendGroup label={t('reflections.skipped')} counts={reflections.skipped} order={SKIP_ORDER} />
          </div>
        </div>
      </div>
    </div>
  );
}
