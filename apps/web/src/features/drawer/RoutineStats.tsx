// Routine stats section: adherence cards + 12-week bar chart.
import { useTranslation } from 'react-i18next';
import type { RoutineStats as RoutineStatsType } from '@prime/contracts';
import { isHexColor, isPresetColor, resolveHex } from '../../lib/color.ts';
import { BarSeries } from '../../ui/index.ts';

export function RoutineStats({ stats, color }: { stats: RoutineStatsType; color?: string }) {
  const { t } = useTranslation('drawer');

  const pct = (v: number | null) => (v == null ? '–' : `${Math.round(v * 100)}%`);

  const bars = stats.series12w.map((v, i) => ({
    label: `w${i + 1}`,
    value: (v ?? 0) * 100,
    color:
      i === stats.series12w.length - 1
        ? 'var(--accent)'
        : `color-mix(in oklab, ${colorVar(color)} 35%, transparent)`,
  }));

  return (
    <div className="dr-stats">
      <div className="dr-statgrid">
        <StatCard label={t('routine.adherenceWeek')} value={pct(stats.adherence.week)} />
        <StatCard label={t('routine.adherenceMonth')} value={pct(stats.adherence.month)} />
        <StatCard label={t('routine.adherenceAll')} value={pct(stats.adherence.all)} />
      </div>
      <div className="dr-pair">
        <StatCard label={t('routine.currentStreak')} value={`${stats.currentStreak}`} sub={t('routine.inARow')} />
        <StatCard label={t('routine.bestStreak')} value={`${stats.bestStreak}`} sub={t('routine.inARow')} />
      </div>
      <div className="dr-section" style={{ marginTop: 4 }}>
        <div className="dr-section__head">
          <span className="dr-section__title">{t('routine.adherence12w')}</span>
          <span className="fs-11 text-3">{t('routine.pctOfOccurrences')}</span>
        </div>
        <BarSeries data={bars} width={240} height={116} />
      </div>
    </div>
  );
}

function colorVar(color?: string): string {
  if (!color) return 'var(--accent)';
  if (isPresetColor(color) || isHexColor(color)) return resolveHex(color);
  return 'var(--accent)';
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="dr-stat">
      <div className="dr-stat__label">{label}</div>
      <div className="dr-stat__val">
        {value} {sub && <span className="fs-14 text-2" style={{ fontWeight: 500 }}>{sub}</span>}
      </div>
    </div>
  );
}
