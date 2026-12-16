// Overlay-layer content: drag-hint quality bands, the suggest hover ghost and
// plan-review ghosts, all rendered inside every day column via the shared
// overlay slot. Registered once by register().
import type { CSSProperties } from 'react';
import type { EpochMs, TimeZone } from '@prime/contracts';
import { wallMinutesFrom } from '@prime/core';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../../hooks/useQueries.ts';
import { useDrag } from '../../state/drag.ts';
import { usePlan } from '../../state/plan.ts';
import { Icon } from '../../ui/index.ts';
import { registerOverlayLayer } from '../calendar/overlaySlot.ts';
import type { DayModel } from '../calendar/data.ts';
import { useDragHints } from './dragHints.ts';
import { useSuggestUi } from './store.ts';
import { usePlanSession } from './planSession.ts';
import { bandClass } from './bands.ts';

function wallHour(date: string, t: EpochMs, tz: TimeZone): number {
  return wallMinutesFrom(date, '00:00', t, tz) / 60;
}

/** Register the single overlay-layer renderer. Call once at boot. */
export function registerOverlay(): void {
  registerOverlayLayer((day) => <OverlayContent day={day} />);
}

function OverlayContent({ day }: { day: DayModel }) {
  const { t } = useTranslation('suggest');
  const session = useDrag((s) => s.session);
  const bands = useDragHints((s) => s.bands);
  const hover = useSuggestUi((s) => s.hoverGhost);
  const reviewMode = usePlan((s) => s.reviewMode);
  const ghosts = usePlan((s) => s.ghosts);
  const rows = usePlanSession((s) => s.rows);
  const { data: settings } = useSettings();
  const tz = settings?.timezone ?? 'UTC';

  const dayBands = session ? bands.filter((b) => b.to > day.dayStart && b.from < day.nextStart) : [];
  const dayGhosts = reviewMode
    ? ghosts.filter((g) => g.endAt > day.dayStart && g.startAt < day.nextStart)
    : [];

  return (
    <>
      {dayBands.map((b, i) => (
        <span
          key={`hint-${i}`}
          className={`band ${bandClass(b.quality)}`}
          style={
            {
              '--start': wallHour(day.date, Math.max(b.from, day.dayStart), tz),
              '--dur': (Math.min(b.to, day.nextStart) - Math.max(b.from, day.dayStart)) / 3_600_000,
            } as CSSProperties
          }
        >
          {b.label && <span className="band__label">{b.label}</span>}
        </span>
      ))}

      {hover && hover.to > day.dayStart && hover.from < day.nextStart && (
        <span
          className="sg-hover-ghost"
          style={
            {
              '--start': wallHour(day.date, Math.max(hover.from, day.dayStart), tz),
              '--dur': (Math.min(hover.to, day.nextStart) - Math.max(hover.from, day.dayStart)) / 3_600_000,
            } as CSSProperties
          }
          aria-hidden="true"
        />
      )}

      {dayGhosts.map((g) => {
        const row = rows.find((r) => r.taskId === g.taskId);
        const color = row?.color ?? 'graphite';
        const projectColor = row?.projectColor ?? null;
        const title = row?.title ?? '';
        return (
          <span
            key={`ghost-${g.taskId}`}
            className={['blk', 'blk--full', 'blk--project', 'is-ghost', `c-${color}`, projectColor && `p-${projectColor}`]
              .filter(Boolean)
              .join(' ')}
            style={
              {
                '--start': wallHour(day.date, Math.max(g.startAt, day.dayStart), tz),
                '--dur': (Math.min(g.endAt, day.nextStart) - Math.max(g.startAt, day.dayStart)) / 3_600_000,
              } as CSSProperties
            }
            aria-hidden="true"
          >
            <span className="blk__ghost-label">
              <Icon name="sparkles" />
              {t('ghost.suggested')}
            </span>
            <p className="blk__title">{title}</p>
          </span>
        );
      })}
    </>
  );
}
