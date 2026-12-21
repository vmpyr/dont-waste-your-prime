// Calendar block — the core component. Markup matches the design system.
import type { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { formatDuration, formatRange, formatTime } from '@prime/core';
import type { TimeZone } from '@prime/contracts';
import { Icon } from '../../../ui/index.ts';
import { blockColorProps } from '../../../lib/color.ts';
import type { DayBlock } from '../data.ts';
import { dragController } from '../drag/controller.ts';
import { ariaStatus, blockClasses } from './blockModel.ts';
import { useTranslation } from 'react-i18next';
import { openCompletion, reopenTaskWithUndo } from '../../completion/index.ts';
import { instantDone } from '../../completion/register.ts';
import { isDraggableItem } from '../drag/locked.ts';

export interface BlockCallbacks {
  onOpen: () => void;
  onMenu: (x: number, y: number) => void;
  onDragStart: (e: ReactPointerEvent) => void;
  onResizeStart: (e: ReactPointerEvent) => void;
}

interface Props {
  block: DayBlock;
  tz: TimeZone;
  hour12: boolean;
  selected: boolean;
  ghost?: boolean;
  dragging?: boolean;
  /** This block is the stationary origin of an active drag (dims in place). */
  dragOrigin?: boolean;
  elapsedMin?: number;
  callbacks: BlockCallbacks;
}

export function CalendarBlock({
  block,
  tz,
  hour12,
  selected,
  ghost,
  dragging,
  dragOrigin,
  elapsedMin,
  callbacks,
}: Props) {
  const { t } = useTranslation('calendar');
  const { item } = block;
  const locked = !isDraggableItem(item);
  const durationMin = Math.max(1, Math.round((block.to - block.from) / 60000));
  const cp = blockColorProps(item.color, item.projectColor);
  const classes = [
    cp.className,
    dragOrigin && 'cal-blk--drag-origin',
    locked && 'blk--locked',
    ...blockClasses(item, {
      selected,
      dragging,
      ghost,
      conflict: block.conflict,
      night: block.night,
    }),
  ].filter(Boolean);
  const style = {
    '--start': block.startH,
    '--dur': Math.max(block.durH, 0.25),
    '--lane': block.lane,
    '--lanes': block.lanes,
    ...cp.style,
  } as CSSProperties;

  const state = ariaStatus(item);
  const dayAbbr = t(`weekday.${dayOfWeek(item.startAt, tz)}`);
  const ariaLabel = t('block.aria', {
    kind: t(`kind.${item.type}`),
    title: item.title,
    day: dayAbbr,
    from: formatTime(item.startAt, tz, hour12),
    to: formatTime(item.endAt, tz, hour12),
    state: state ? `, ${state}` : '',
  });

  const compact = durationMin < 30;
  const short = durationMin >= 30 && durationMin < 45;
  const time = compact
    ? formatTime(item.startAt, tz, hour12)
    : formatRange(item.startAt, item.endAt, tz, hour12);
  const metaIcons = metaIconsFor(block, t);
  const hasMeta = metaIcons.length > 0 || item.status === 'in_progress';
  const showTimeSpan = compact || short;

  return (
    <button
      type="button"
      className={['blk', ...classes].filter(Boolean).join(' ')}
      style={style}
      aria-label={ariaLabel}
      onClick={(e) => {
        if (dragController.shouldSuppressClick()) return;
        const checkEl = (e.target as HTMLElement | null)?.closest(
          '.blk__check',
        ) as HTMLElement | null;
        if (item.type === 'task' && checkEl) {
          e.stopPropagation();
          if (item.status === 'done' || item.status === 'skipped') {
            reopenTaskWithUndo(item.id);
          } else if ((e as ReactMouseEvent).shiftKey) {
            instantDone(item.id);
          } else {
            openCompletion(item.id, checkEl);
          }
          return;
        }
        // Shift-click a task block = instant done (no drawer needed).
        if (item.type === 'task' && (e as ReactMouseEvent).shiftKey && !locked) {
          instantDone(item.id);
          return;
        }
        callbacks.onOpen();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        callbacks.onMenu(e.clientX, e.clientY);
      }}
      onPointerDown={(e) => {
        if (locked) return;
        if ((e.target as HTMLElement | null)?.closest('.blk__check')) return;
        callbacks.onDragStart(e);
      }}
    >
      {ghost && (
        <span className="blk__ghost-label">
          <Icon name="sparkles" />
          {t('block.ghostLabel')}
        </span>
      )}
      <span className="blk__title">{item.title}</span>
      {dragging && (
        <span className="blk__drag-label">
          {t('block.dragLabel', {
            day: dayAbbr,
            from: formatTime(item.startAt, tz, hour12),
            to: formatTime(item.endAt, tz, hour12),
            duration: formatDuration(
              Math.max(1, Math.round((item.endAt - item.startAt) / 60000)),
            ),
          })}
        </span>
      )}
      {showTimeSpan && <span className="blk__time">{time}</span>}
      {showTimeSpan && (metaIcons.length > 0 || item.status === 'in_progress') && (
        <span className="blk__meta">
          {item.status === 'in_progress' && <span className="blk__pulse" />}
          {metaIcons}
          {item.status === 'in_progress' && elapsedMin != null && (
            <span>{formatDuration(elapsedMin)}</span>
          )}
        </span>
      )}
      {item.missed && (
        <span className="blk__missed-icon">
          <Icon name="alert-triangle" />
        </span>
      )}
      {!showTimeSpan &&
        (hasMeta ? (
          <span className="blk__meta">
            {item.status === 'in_progress' && <span className="blk__pulse" />}
            <span className="blk__time">{time}</span>
            {metaIcons}
            {item.status === 'in_progress' && elapsedMin != null && (
              <span>{formatDuration(elapsedMin)}</span>
            )}
          </span>
        ) : (
          <span className="blk__time">{time}</span>
        ))}
      {item.type === 'task' && (
        <span className="blk__check" aria-hidden="true">
          <Icon name="check" className="i i--check" />
          <Icon name="minus" className="i i--skip" />
        </span>
      )}
      {item.missed && !compact && !short && (
        <span className="blk__badge">
          <Icon name="alert-triangle" />
          {t('block.missed')}
        </span>
      )}
      {!locked && (
        <span
          className="blk__resize-handle"
          onPointerDown={(e) => {
            e.stopPropagation();
            callbacks.onResizeStart(e);
          }}
        />
      )}
    </button>
  );
}

function metaIconsFor(block: DayBlock, t: (key: string) => string): ReactNode[] {
  const { item } = block;
  const icons: ReactNode[] = [];
  if (item.routineId || item.recurring) icons.push(<Icon name="repeat" key="repeat" />);
  if (item.nightPlaced || block.night) icons.push(<Icon name="moon" key="moon" />);
  if (item.hasNotes) icons.push(<Icon name="note" key="note" />);
  if (block.conflict) icons.push(<Icon name="columns" key="conflict" className="i" />);
  void t;
  return icons;
}

function dayOfWeek(t: number, tz: TimeZone): number {
  return Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz).dayOfWeek;
}
