// 12-week time-weighted completion sparkline card (inline SVG like the
// gridlines, area fill, dots, last-point tooltip, month labels).
import { useTranslation } from 'react-i18next';
import type { ReportListItem } from '@prime/contracts';
import { pct } from '../format.ts';
import { weekRangeLabel } from '../week.ts';

const W = 640;
const H = 190;
const X0 = 30;
const X1 = 620;
const Y100 = 16;
const Y0 = 146;

const yFor = (frac: number): number => Y0 - frac * (Y0 - Y100);

function labelIndices(n: number): number[] {
  const idx = new Set<number>();
  if (n <= 0) return [];
  idx.add(0);
  if (n > 1) {
    idx.add(Math.floor(n / 4));
    idx.add(Math.floor(n / 2));
    idx.add(Math.floor((3 * n) / 4));
    idx.add(n - 1);
  }
  return [...idx].sort((a, b) => a - b);
}

export function SparklineCard({ items }: { items: ReportListItem[] }) {
  const { t } = useTranslation('reports');
  const recent = items.slice(0, 12);
  const lastItem = recent.at(-1);
  if (!lastItem) return null;
  // Oldest → newest for the chart; the newest report sits at the right edge.
  const series = [...recent].reverse();
  const n = series.length;
  const step = n > 1 ? (X1 - X0) / (n - 1) : 0;
  const point = (i: number): [number, number] => [X0 + i * step, yFor(series[i]?.completionTime ?? 0)];
  const line = series.map((_, i) => point(i));
  const last = point(n - 1);
  const avg = recent.reduce((s, r) => s + r.completionTime, 0) / recent.length;
  let best = lastItem;
  for (const r of recent) {
    if (r.completionTime > best.completionTime) best = r;
  }
  const labels = labelIndices(n);
  const tooltipX = last[0] > 460 ? last[0] - 126 : 40;

  return (
    <div className="rp-card">
      <div className="rp-card__head">
        <span className="rp-card__title">{t('completionLast12')}</span>
        <span style={{ flex: 1 }} />
        <span className="rp-card__sub">{t('sparkSub')}</span>
      </div>
      <div className="rp-card__pad rp-spark">
        <div className="rp-spark__chart">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('completionLast12')}>
            {[Y100, (Y100 + Y0) / 2, Y0].map((y) => (
              <line key={y} x1={X0} y1={y} x2={X1} y2={y} stroke="var(--border)" strokeWidth={1} />
            ))}
            {[100, 50, 0].map((v, i) => {
              const y = Y100 + i * ((Y0 - Y100) / 2);
              return (
                <text key={v} x={X0 - 6} y={y} textAnchor="end" style={{ fontSize: 9, fill: 'var(--text-3)', fontVariantNumeric: 'tabular-nums' }}>
                  {v}
                </text>
              );
            })}
            {n > 1 && (
              <polygon
                points={`${line.map(([x, y]) => `${x},${y}`).join(' ')} ${X1},${Y0} ${X0},${Y0}`}
                fill="var(--accent)"
                opacity={0.07}
              />
            )}
            {n > 1 && (
              <polyline
                points={line.map(([x, y]) => `${x},${y}`).join(' ')}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
            {line.map(([x, y], i) => (
              <circle
                key={i}
                cx={x}
                cy={y}
                r={i === n - 1 ? 4.2 : 2.6}
                fill="var(--accent)"
                stroke={i === n - 1 ? 'var(--surface)' : undefined}
                strokeWidth={i === n - 1 ? 2 : undefined}
                opacity={i === n - 1 ? 1 : 0.5}
              />
            ))}
            <g>
              <rect x={tooltipX} y={8} width={120} height={40} rx={7} fill="var(--surface)" stroke="var(--border)" strokeWidth={1} />
              <line x1={tooltipX + 98} y1={48} x2={last[0]} y2={last[1] - 2} stroke="var(--border)" strokeWidth={1} />
              <text x={tooltipX + 14} y={25} style={{ fontSize: 12, fontWeight: 700, fill: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>
                {pct(lastItem.completionTime)}
              </text>
              <text x={tooltipX + 14} y={40} style={{ fontSize: 9.5, fill: 'var(--text-2)' }}>
                {weekRangeLabel(lastItem.weekStart)}
              </text>
            </g>
            {labels.map((i, k) => {
              const anchor = k === 0 ? 'start' : i === n - 1 ? 'end' : 'middle';
              const [x] = point(i);
              return (
                <text
                  key={i}
                  x={x}
                  y={168}
                  textAnchor={anchor}
                  style={{ fontSize: 9.5, fill: 'var(--text-3)' }}
                >
                  {weekRangeLabel(series[i]?.weekStart ?? '')}
                </text>
              );
            })}
          </svg>
        </div>
        <div className="rp-spark__side">
          <div className="rp-spark__stat">
            <b>{pct(lastItem.completionTime)}</b>
            <span>{t('lastReport', { range: weekRangeLabel(lastItem.weekStart) })}</span>
          </div>
          <div className="rp-spark__stat">
            <b>{pct(avg)}</b>
            <span>{t('average12')}</span>
          </div>
          <div className="rp-spark__stat">
            <b>{pct(best.completionTime)}</b>
            <span>{t('best', { range: weekRangeLabel(best.weekStart) })}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
