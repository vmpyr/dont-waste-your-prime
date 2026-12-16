// TimeGrid: head → night strip → all-day lane → body
// (gutter + day columns). Registers itself with the drag controller and owns
// the click-drag create selection + inline create popover.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { boundaryFor, formatLocalTime } from '@prime/core';
import type { LocalDate, SpaceDTO } from '@prime/contracts';
import { getCalendarKeyActions } from '../keys.ts';
import { useSelection } from '../../../state/selection.ts';
import type { CalendarContext, DayModel } from '../data.ts';
import { dragController, type GridRef } from '../drag/controller.ts';
import { NightStrip, type NightDot } from './NightStrip.tsx';
import { AllDayLane } from './AllDayLane.tsx';
import { DayColumn } from './DayColumn.tsx';
import { Gutter } from './Gutter.tsx';
import { NowLine } from './NowLine.tsx';
import { useCreateSelection } from '../create/useCreateSelection.ts';
import { InlineCreatePopover, type AnchorRect } from '../create/InlineCreatePopover.tsx';

interface CreateTarget {
  date: LocalDate;
  fromMin: number;
  toMin: number;
  anchor: AnchorRect;
}

interface Props {
  days: DayModel[];
  ctx: CalendarContext;
  nightExpanded: boolean;
  onToggleNight: () => void;
  stripVisible: boolean;
  dayMode?: boolean;
  now: number;
  elapsedByTask: Map<string, number>;
  onOpenItem: (type: 'task' | 'event', id: string) => void;
  onDayClick: (date: LocalDate) => void;
  overlayLayer?: (day: DayModel) => ReactNode;
  spaces?: SpaceDTO[];
  defaultSpaceId: string;
}

export function TimeGrid({
  days,
  ctx,
  nightExpanded,
  onToggleNight,
  stripVisible,
  dayMode,
  now,
  elapsedByTask,
  onOpenItem,
  onDayClick,
  overlayLayer,
  spaces,
  defaultSpaceId,
}: Props) {
  const { t } = useTranslation('calendar');
  const bodyRef = useRef<HTMLDivElement>(null);
  const colRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [createTarget, setCreateTarget] = useState<CreateTarget | null>(null);

  const firstDay = days[0];
  const axisStartH = firstDay?.axisStartH ?? 7;
  const axisEndH = firstDay?.axisEndH ?? 17;

  // Register the grid geometry with the drag controller.
  useEffect(() => {
    if (days.length === 0) return;
    const ref: GridRef = {
      bodyEl: bodyRef.current,
      columns: days.map((d) => ({ date: d.date, el: colRefs.current[d.date] ?? null })),
      axisStartH,
      hourPx: ctx.hourPx,
      tz: ctx.tz,
      boundaries: ctx.boundaries,
      granularityMin: ctx.granularityMin,
    };
    dragController.registerGrid(ref);
    return () => dragController.unregisterGrid();
  }, [days, axisStartH, ctx]);

  const onBackgroundPointerDown = useCreateSelection({
    axisStartH,
    hourPx: ctx.hourPx,
    granularityMin: ctx.granularityMin,
    onComplete: (target) => setCreateTarget(target),
  });

  const todayVisible = useMemo(() => days.some((d) => d.isToday), [days]);
  const nowH =
    Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(ctx.tz).hour +
    Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(ctx.tz).minute / 60;
  const showNowLine = todayVisible && nowH >= axisStartH && nowH <= axisEndH;

  const nightFrom = boundaryFor(days[0]?.date ?? '1970-01-01', ctx.boundaries).end;
  const nightTo = boundaryFor(days[0]?.date ?? '1970-01-01', ctx.boundaries).start;
  const nightDots: NightDot[] = days
    .map((d) => d.nightDot)
    .filter((d): d is NonNullable<typeof d> => d != null);

  const gridRef = useRef<HTMLDivElement>(null);

  // Arrow-key selection between blocks + calendar-scope keys.
  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      const sel = useSelection.getState().selection;
      const select = useSelection.getState().select;
      if (e.key === 'Escape') {
        select(null);
        return;
      }
      if (e.key === 'Enter') {
        if (sel) {
          e.preventDefault();
          getCalendarKeyActions().openSelected();
        }
        return;
      }
      if (e.key === 'e' || e.key === 'E') {
        e.preventDefault();
        getCalendarKeyActions().moveTo();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        getCalendarKeyActions().del();
        return;
      }
      // Arrow navigation within the grid — stop the global prev/next commands.
      if (e.key.startsWith('Arrow')) {
        e.stopPropagation();
        const flat = days.flatMap((day, di) =>
          day.blocks.filter((b) => !b.hidden).map((b) => ({ di, block: b })),
        );
        if (flat.length === 0) return;
        const idx = sel
          ? flat.findIndex((f) => f.block.item.id === sel.id && f.block.item.type === sel.kind)
          : -1;
        let next: number | null = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          const step = e.key === 'ArrowRight' ? 1 : -1;
          next =
            idx === -1
              ? e.key === 'ArrowRight'
                ? 0
                : flat.length - 1
              : (idx + step + flat.length) % flat.length;
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          const step = e.key === 'ArrowDown' ? 1 : -1;
          if (idx !== -1) {
            const col = flat.filter((f) => f.di === flat[idx]?.di);
            const colIdx = col.findIndex((f) => f.block.item.id === sel?.id);
            const target = col[colIdx + step];
            if (target) next = flat.findIndex((f) => f === target);
          }
          if (next === null) next = idx === -1 ? 0 : idx;
        }
        const chosen = flat[next ?? 0];
        if (chosen) select({ kind: chosen.block.item.type, id: chosen.block.item.id });
        return;
      }
    },
    [days],
  );

  if (days.length === 0) return null;

  const calClass = ['cal', days.length === 1 ? 'cal--single' : '', dayMode && 'cal--day']
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={gridRef}
      className={calClass}
      role="grid"
      tabIndex={0}
      aria-label={t('a11y.grid', { view: '', date: days[0]?.date ?? '' })}
      style={{ '--grid-start': axisStartH } as CSSProperties}
      onKeyDown={onKeyDown}
    >
      <div className="cal__head" role="row">
        <div />
        {days.map((day) => (
          <button
            type="button"
            key={day.date}
            role="columnheader"
            className={['cal__day', day.isToday && 'is-today'].filter(Boolean).join(' ')}
            onClick={() => onDayClick(day.date)}
          >
            <span className="cal__weekday">{t(`weekday.${weekdayOf(day.date)}`)}</span>
            <span className="cal__date">{dateNumber(day.date)}</span>
          </button>
        ))}
      </div>

      {stripVisible && (
        <NightStrip
          nightFrom={nightFrom}
          nightTo={nightTo}
          dots={nightDots}
          expanded={nightExpanded}
          onToggle={onToggleNight}
          hour12={ctx.hour12}
        />
      )}

      <AllDayLane days={days} onOpen={onOpenItem} />

      <div className="cal__body" ref={bodyRef}>
        {showNowLine && <NowLine now={now} tz={ctx.tz} hour12={ctx.hour12} />}
        <div
          className="cal__gutter"
          style={{ minHeight: `${(axisEndH - axisStartH) * ctx.hourPx}px` } as CSSProperties}
        >
          <Gutter
            axisStartH={axisStartH}
            axisEndH={axisEndH}
            nowH={showNowLine ? nowH : null}
            formatHour={(h) => formatLocalTime(hourLabel(h), ctx.hour12)}
          />
        </div>
        {days.map((day) => (
          <div
            key={day.date}
            data-col-date={day.date}
            ref={(el) => {
              colRefs.current[day.date] = el;
            }}
            style={{ display: 'contents' }}
          >
            <DayColumn
              day={day}
              ctx={ctx}
              nightExpanded={nightExpanded}
              now={now}
              elapsedByTask={elapsedByTask}
              onOpenItem={onOpenItem}
              overlayLayer={overlayLayer}
              onBackgroundPointerDown={onBackgroundPointerDown}
            />
          </div>
        ))}
      </div>

      {createTarget && (
        <InlineCreatePopover
          date={createTarget.date}
          fromMin={createTarget.fromMin}
          toMin={createTarget.toMin}
          anchor={createTarget.anchor}
          tz={ctx.tz}
          spaces={spaces}
          defaultSpaceId={defaultSpaceId}
          onClose={() => setCreateTarget(null)}
        />
      )}
    </div>
  );
}

function weekdayOf(date: LocalDate): number {
  return Temporal.PlainDate.from(date).dayOfWeek;
}
function dateNumber(date: LocalDate): string {
  return String(Temporal.PlainDate.from(date).day);
}
/** Integer hour → 'HH:00' local time string for gutter labels. */
function hourLabel(h: number): string {
  const m = ((h % 24) + 24) % 24;
  return `${String(m).padStart(2, '0')}:00`;
}
