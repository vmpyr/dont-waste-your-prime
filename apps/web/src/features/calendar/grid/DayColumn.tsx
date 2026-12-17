// Day column: one logical day spanning day-start → next day-start.
// Renders blocks (packed into lanes), actual bars, conflict rails, the night
// zone hatch, learned-break overlay bands, and the overlay layer slot.
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDuration } from '@prime/core';
import { useDrag } from '../../../state/drag.ts';
import { useSelection, type Selection } from '../../../state/selection.ts';
import type { CalendarContext, DayBlock, DayModel } from '../data.ts';
import { dragController } from '../drag/controller.ts';
import { useDropHandler } from '../drag/useDropHandler.ts';
import { useDragLabelFormatter } from '../drag/label.ts';
import { toDragItem } from '../drag/item.ts';
import { CalendarBlock, type BlockCallbacks } from '../block/CalendarBlock.tsx';
import { ActualBar } from '../block/ActualBar.tsx';
import { StackChip } from '../block/StackChip.tsx';
import { BlockSwipe } from '../../mobile/gestures/BlockSwipe.tsx';
import { useBreakpoint } from '../../../hooks/useBreakpoint.ts';
import { useCalendarMenu } from '../menu.ts';
import { useGridSelection } from '../create/selection.ts';
import { minutesToTime } from '../drag/snapping.ts';
import { NowLineToday } from './NowLine.tsx';

interface Props {
  day: DayModel;
  ctx: CalendarContext;
  nightExpanded: boolean;
  now: number;
  elapsedByTask: Map<string, number>;
  onOpenItem: (type: 'task' | 'event', id: string) => void;
  overlayLayer?: (day: DayModel) => ReactNode;
  onBackgroundPointerDown: (date: string, e: ReactPointerEvent, el: HTMLElement) => void;
}

export function DayColumn({
  day,
  ctx,
  nightExpanded,
  now,
  elapsedByTask,
  onOpenItem,
  overlayLayer,
  onBackgroundPointerDown,
}: Props) {
  const { t } = useTranslation('calendar');
  const dragSession = useDrag((s) => s.session);
  const gridSel = useGridSelection((s) => s.sel);
  const selection = useSelection((s) => s.selection);
  const spanH = day.axisEndH - day.axisStartH;

  const selectionRect =
    gridSel && gridSel.date === day.date ? (
      <span
        className="cal-sel"
        style={
          {
            '--start': gridSel.fromMin / 60,
            '--dur': Math.max(0.25, (gridSel.toMin - gridSel.fromMin) / 60),
          } as CSSProperties
        }
      >
        <span className="cal-sel__label">
          {t('create.selection', {
            from: minutesToTime(gridSel.fromMin),
            to: minutesToTime(gridSel.toMin),
            duration: formatDuration(Math.round((gridSel.toMin - gridSel.fromMin) / 15) * 15),
          })}
        </span>
      </span>
    ) : null;

  return (
    <div
      className="cal__col"
      role="gridcell"
      data-date={day.date}
      aria-label={t('a11y.dayCell', {
        weekday: weekdayName(day, t),
        day: dayNumber(day),
        month: monthOf(day),
      })}
      style={{ minHeight: `${spanH * ctx.hourPx}px` } as CSSProperties}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onBackgroundPointerDown(day.date, e, e.currentTarget);
      }}
    >
      {selectionRect}
      {day.isToday && now >= day.dayStart && now < day.nextStart && (
        <NowLineToday now={now} tz={ctx.tz} />
      )}

      {nightExpanded &&
        day.nightSpans.map((span, i) => (
          <span
            key={`night-${i}`}
            className="night-zone"
            style={{ '--start': span.startH, '--dur': span.durH } as CSSProperties}
          >
            {span.boundaryLabel && (
              <span className="night-zone__end">
                {t('night.boundary', { time: span.boundaryLabel })}
              </span>
            )}
          </span>
        ))}

      {ctx.breakOverlay &&
        day.bands.map((band, i) => (
          <span
            key={`band-${i}`}
            className={`band band--${band.quality}`}
            style={{ '--start': band.startH, '--dur': band.durH } as CSSProperties}
          >
            {band.label && <span className="band__label">{band.label}</span>}
          </span>
        ))}

      {overlayLayer?.(day)}

      {day.rails.map((rail, i) => (
        <span
          key={`rail-${i}`}
          className="conflict-rail"
          style={{ '--start': rail.startH, '--dur': rail.durH } as CSSProperties}
        />
      ))}

      {day.blocks.map((block) =>
        block.hidden ? null : (
          <BlockSlot
            key={block.item.id}
            block={block}
            ctx={ctx}
            selected={isSelected(block.item.id, block.item.type, selection)}
            elapsedByTask={elapsedByTask}
            onOpenItem={onOpenItem}
            dragOrigin={dragSession?.kind === 'block' && dragSession.itemId === block.item.id}
          />
        ),
      )}

      {dragSession?.kind === 'block' && dragSession.itemId && (
        <DragPlaceholder day={day} itemId={dragSession.itemId} />
      )}

      {day.hiddenCount > 0 && (
        <StackChip
          count={day.hiddenCount}
          onOpen={() => {
            const first = day.blocks.find((b) => b.hidden);
            if (first) onOpenItem(first.item.type, first.item.id);
          }}
        />
      )}

      {day.blocks.map((block) => {
        if (block.hidden || !block.item.actual) return null;
        const start = Math.max(block.item.actual.start, day.dayStart);
        const end = Math.min(block.item.actual.end, day.nextStart);
        if (start >= end) return null;
        const startH = (start - day.dayStart) / 3600000 + day.axisStartH;
        const endH = (end - day.dayStart) / 3600000 + day.axisStartH;
        return (
          <ActualBar
            key={`actual-${block.item.id}`}
            startH={startH}
            durH={Math.max(0.08, endH - startH)}
            color={block.item.color}
            actualStart={block.item.actual.start}
            actualEnd={block.item.actual.end}
            tz={ctx.tz}
            hour12={ctx.hour12}
          />
        );
      })}
    </div>
  );
}

interface BlockSlotProps {
  block: DayBlock;
  ctx: CalendarContext;
  selected: boolean;
  elapsedByTask: Map<string, number>;
  dragOrigin: boolean;
  onOpenItem: (type: 'task' | 'event', id: string) => void;
}

function BlockSlot({ block, ctx, selected, elapsedByTask, dragOrigin, onOpenItem }: BlockSlotProps) {
  const item = toDragItem(block);
  const dropFor = useDropHandler(ctx.tz, ctx.hour12);
  const formatLabel = useDragLabelFormatter(ctx.tz, ctx.hour12);
  const swipe = useBreakpoint() === 'mobile';

  const callbacks: BlockCallbacks = {
    onOpen: () => onOpenItem(block.item.type, block.item.id),
    onMenu: (x, y) =>
      useCalendarMenu.getState().open(x, y, {
        type: block.item.type,
        id: block.item.id,
        title: block.item.title,
        startAt: block.from,
        endAt: block.to,
        eventId: block.item.eventId,
        occurrenceKey: block.item.occurrenceKey,
        recurring: block.item.recurring,
        routineId: block.item.routineId,
      }),
    onDragStart: (e) => {
      dragController.begin(e.nativeEvent, e.currentTarget as HTMLElement, {
        kind: 'move',
        item,
        grabOffsetMin: grabOffset(e.nativeEvent, e.currentTarget as HTMLElement, ctx.hourPx),
        formatLabel,
        onDrop: (d) => dropFor(item, d),
      });
    },
    onResizeStart: (e) => {
      dragController.begin(e.nativeEvent, e.currentTarget as HTMLElement, {
        kind: 'resize',
        item,
        grabOffsetMin: 0,
        formatLabel,
        onDrop: (d) => dropFor(item, d),
      });
    },
  };

  const elapsedMin =
    block.item.type === 'task' ? (elapsedByTask.get(block.item.id) ?? undefined) : undefined;

  const content = (
    <CalendarBlock
      block={block}
      tz={ctx.tz}
      hour12={ctx.hour12}
      selected={selected}
      dragOrigin={dragOrigin}
      elapsedMin={elapsedMin}
      callbacks={callbacks}
    />
  );
  // Swipe actions are a touch affordance; on wider screens the block renders bare.
  if (!swipe) return content;

  return (
    <BlockSwipe
      type={block.item.type}
      id={block.item.id}
      style={
        {
          '--start': block.startH,
          '--dur': Math.max(block.durH, 0.25),
          '--lane': block.lane,
          '--lanes': block.lanes,
        } as CSSProperties
      }
    >
      {content}
    </BlockSwipe>
  );
}

/** Dashed placeholder left at the drag origin while a block is being moved. */
function DragPlaceholder({ day, itemId }: { day: DayModel; itemId: string }) {
  const block = day.blocks.find((b) => b.item.id === itemId);
  if (!block) return null;
  return (
    <span
      className="drag-placeholder"
      style={
        {
          '--start': block.startH,
          '--dur': Math.max(block.durH, 0.25),
          '--lane': block.lane,
          '--lanes': block.lanes,
        } as CSSProperties
      }
    />
  );
}

function isSelected(id: string, type: 'task' | 'event', selection: Selection | null): boolean {
  if (!selection) return false;
  return selection.kind === type && selection.id === id;
}

function grabOffset(e: PointerEvent, el: HTMLElement, hourPx: number): number {
  return ((e.clientY - el.getBoundingClientRect().top) / hourPx) * 60;
}

function weekdayName(day: DayModel, t: (key: string) => string): string {
  return t(`weekdayFull.${Temporal.PlainDate.from(day.date).dayOfWeek}`);
}
function dayNumber(day: DayModel): string {
  return String(Temporal.PlainDate.from(day.date).day);
}
function monthOf(day: DayModel): string {
  return Temporal.PlainDate.from(day.date).toLocaleString('en', { month: 'long' });
}

export { dayNumber, monthOf };
