// By-space table with nested projects, planned/actual bars and target tick.
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { ReportSpace } from '@prime/contracts';
import { formatDuration } from '@prime/core/format';
import { useBreakpoint } from '../../../hooks/useBreakpoint.ts';
import { blockColorProps, colorProps } from '../../../lib/color.ts';
import { pct } from '../format.ts';

const clamp = (x: number): number => Math.min(1, Math.max(0, x));

interface BarPct {
  planned: number | null;
  done: number;
  tick: number | null;
}

/** Bar reference is the target for goal spaces, planned otherwise. */
function barPct(planned: number, actual: number, target: number | null): BarPct {
  if (target != null && target > 0) {
    return { planned: clamp(planned / target), done: clamp(actual / target), tick: 1 };
  }
  return { planned: null, done: planned > 0 ? clamp(actual / planned) : 0, tick: null };
}

function barStyle(planned: number, actual: number, target: number | null): CSSProperties {
  const b = barPct(planned, actual, target);
  return {
    '--done': `${b.done * 100}%`,
    '--planned': b.planned != null ? `${b.planned * 100}%` : undefined,
    '--tick': b.tick != null ? `${b.tick * 100}%` : undefined,
  } as CSSProperties;
}

function SpaceName({ name, project = false }: { name: string; project?: boolean }) {
  return (
    <div className="rp-bs__space">
      {project ? <span className="rp-bs__pbar" /> : <span className="dot" />}
      <span className="rp-bs__name">{name}</span>
    </div>
  );
}

/** Desktop table (`.rp-bs`) + mobile list (`.rp-mbs`) share the same data. */
export function BySpace({ spaces }: { spaces: ReportSpace[] }) {
  const { t } = useTranslation('reports');
  const breakpoint = useBreakpoint();
  const mobile = breakpoint === 'mobile';

  if (mobile) {
    return (
      <div className="rp-card">
        <div className="rp-card__head">
          <span className="rp-card__title">{t('bySpace.title')}</span>
          <span style={{ flex: 1 }} />
          <span className="rp-card__sub">{t('bySpace.sub')}</span>
        </div>
        <div className="rp-card__pad rp-mbs">
          {spaces.map((space) => {
            const spaceColor = colorProps(space.color);
            return (
              <div key={space.spaceId}>
                <div
                  className={['rp-mbs__row', spaceColor.className].filter(Boolean).join(' ')}
                  style={spaceColor.style}
                >
                  <div className="rp-mbs__top">
                    <span className="dot" />
                    <span className="rp-mbs__name">{space.name}</span>
                    <span className="rp-mbs__pct">{pct(space.completion)}</span>
                  </div>
                  <span className="rp-mbs__meta">
                    {formatDuration(space.planned)} {t('bySpace.planned')} · {formatDuration(space.actual)}{' '}
                    {t('bySpace.actual')}
                  </span>
                  <div className="rp-mbs__bar">
                    <span
                      className="rp-mbs__fill"
                      style={{ width: `${barPct(space.planned, space.actual, space.target).done * 100}%` }}
                    />
                  </div>
                </div>
                {space.projects.map((proj) => {
                  const projectColor = blockColorProps(space.color, proj.color);
                  return (
                    <div
                      key={proj.projectId}
                      className={['rp-mbs__row', 'rp-mbs__row--project', projectColor.className]
                        .filter(Boolean)
                        .join(' ')}
                      style={projectColor.style}
                    >
                      <div className="rp-mbs__top">
                        <span className="rp-bs__pbar" />
                        <span className="rp-mbs__name">{proj.name}</span>
                      </div>
                      <span className="rp-mbs__meta">
                        {formatDuration(proj.planned)} → {formatDuration(proj.actual)}
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="rp-card">
      <div className="rp-card__head">
        <span className="rp-card__title">{t('bySpace.title')}</span>
        <span style={{ flex: 1 }} />
        <span className="rp-card__sub">{t('bySpace.sub')}</span>
      </div>
      <div className="rp-bs">
        <div className="rp-bs__head">
          <span>{t('bySpace.space')}</span>
          <span>{t('bySpace.planned')}</span>
          <span>{t('bySpace.actual')}</span>
          <span>{t('bySpace.target')}</span>
          <span>{t('bySpace.completion')}</span>
          <span style={{ textAlign: 'right' }}>{t('bySpace.pct')}</span>
        </div>
        {spaces.map((space) => {
          const spaceColor = colorProps(space.color);
          return (
            <div key={space.spaceId}>
              <div
                className={['rp-bs__row', spaceColor.className].filter(Boolean).join(' ')}
                style={spaceColor.style}
              >
                <SpaceName name={space.name} />
                <span className="rp-bs__num">
                  <b>{formatDuration(space.planned)}</b>
                </span>
                <span className="rp-bs__num">{formatDuration(space.actual)}</span>
                <span className="rp-bs__target">{space.target != null ? formatDuration(space.target) : '—'}</span>
                <div className="rp-bs__bar" style={barStyle(space.planned, space.actual, space.target)}>
                  <span className="rp-bs__bar-planned" />
                  <span className="rp-bs__bar-done" />
                  <span className="rp-bs__bar-tick" />
                </div>
                <span className="rp-bs__pct">{pct(space.completion)}</span>
              </div>
              {space.projects.map((proj) => {
                const projectColor = blockColorProps(space.color, proj.color);
                return (
                  <div
                    key={proj.projectId}
                    className={['rp-bs__row', 'rp-bs__row--project', projectColor.className]
                      .filter(Boolean)
                      .join(' ')}
                    style={projectColor.style}
                  >
                    <SpaceName name={proj.name} project />
                    <span className="rp-bs__num">
                      <b>{formatDuration(proj.planned)}</b>
                    </span>
                    <span className="rp-bs__num">{formatDuration(proj.actual)}</span>
                    <span className="rp-bs__target">—</span>
                    <div className="rp-bs__bar" style={barStyle(proj.planned, proj.actual, proj.target)}>
                      <span className="rp-bs__bar-planned" />
                      <span className="rp-bs__bar-done" />
                      <span className="rp-bs__bar-tick" />
                    </div>
                    <span className="rp-bs__pct" style={{ color: 'var(--text-3)' }}>
                      —
                    </span>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
