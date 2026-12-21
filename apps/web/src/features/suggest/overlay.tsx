// Overlay-layer content: drag-hint quality bands, the suggest hover ghost and
// plan-review ghosts, all rendered inside every day column via the shared
// overlay slot. Registered once by register().
import type { CSSProperties } from 'react';
import type { EpochMs, TimeZone } from '@prime/contracts';
import { projectIntervalToAxis, wallMinutesFrom } from '@prime/core';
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
import { blockColorProps } from '../../lib/color.ts';

function clampMin(min: number): number {
  return Math.max(0, Math.min(1440, min));
}

/** Project an instant interval onto the day's segmented axis (visible slices). */
function projectedSpans(
  day: DayModel,
  from: EpochMs,
  to: EpochMs,
  tz: TimeZone,
): Array<{ startH: number; durH: number }> {
  const a = Math.max(from, day.dayStart);
  const b = Math.min(to, day.nextStart);
  if (a >= b) return [];
  const startMin = clampMin(wallMinutesFrom(day.date, '00:00', a, tz));
  const endMin = clampMin(wallMinutesFrom(day.date, '00:00', b, tz));
  return projectIntervalToAxis(day.axis, startMin, endMin).map((slice) => ({
    startH: slice.topPx / day.axis.hourPx,
    durH: slice.heightPx / day.axis.hourPx,
  }));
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
      {dayBands.flatMap((b, i) =>
        projectedSpans(day, b.from, b.to, tz).map((span, si) => (
          <span
            key={`hint-${i}-${si}`}
            className={`band ${bandClass(b.quality)}`}
            style={
              {
                '--start': span.startH,
                '--dur': span.durH,
              } as CSSProperties
            }
          >
            {si === 0 && b.label && <span className="band__label">{b.label}</span>}
          </span>
        )),
      )}

      {hover &&
        projectedSpans(day, hover.from, hover.to, tz).map((span, i) => (
          <span
            key={`hover-${i}`}
            className="sg-hover-ghost"
            style={
              {
                '--start': span.startH,
                '--dur': span.durH,
              } as CSSProperties
            }
            aria-hidden="true"
          />
        ))}

      {dayGhosts.flatMap((g) => {
        const row = rows.find((r) => r.taskId === g.taskId);
        const color = row?.color ?? 'graphite';
        const projectColor = row?.projectColor ?? null;
        const title = row?.title ?? '';
        const ghostColor = blockColorProps(color, projectColor);
        return projectedSpans(day, g.startAt, g.endAt, tz).map((span, si) => (
          <span
            key={`ghost-${g.taskId}-${si}`}
            className={['blk', 'blk--full', 'blk--project', 'is-ghost', ghostColor.className]
              .filter(Boolean)
              .join(' ')}
            style={
              {
                ...ghostColor.style,
                '--start': span.startH,
                '--dur': span.durH,
              } as CSSProperties
            }
            aria-hidden="true"
          >
            {si === 0 && (
              <span className="blk__ghost-label">
                <Icon name="sparkles" />
                {t('ghost.suggested')}
              </span>
            )}
            <p className="blk__title">{title}</p>
          </span>
        ));
      })}
    </>
  );
}
