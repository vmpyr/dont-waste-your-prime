// Month-view chip: color dot + checkbox (tasks) + title + time.
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { PaletteColor, TimeZone } from '@prime/contracts';
import { formatLocalTime, toLocal } from '@prime/core';
import { Icon } from '../../../ui/index.ts';
import { blockColorProps } from '../../../lib/color.ts';
import { dragController } from '../drag/controller.ts';

interface Props {
  title: string;
  time: number | null; // start instant, or null for all-day
  color: PaletteColor;
  projectColor: PaletteColor | null;
  done?: boolean;
  skipped?: boolean;
  progress?: boolean;
  icon?: 'cake';
  tz: TimeZone;
  hour12: boolean;
  onOpen: () => void;
  onDragStart?: (e: ReactPointerEvent) => void;
}

export function MonthChip({
  title,
  time,
  color,
  projectColor,
  done,
  skipped,
  progress,
  icon,
  tz,
  hour12,
  onOpen,
  onDragStart,
}: Props) {
  const cp = blockColorProps(color, projectColor);
  const classes = [
    'mchip',
    cp.className,
    done && 'is-done',
    progress && 'is-progress',
    skipped && 'cal-mchip--skip',
  ]
    .filter(Boolean)
    .join(' ');
  const timeLabel = time != null ? formatLocalTime(toLocal(time, tz).time, hour12) : null;
  return (
    <button
      type="button"
      className={classes}
      style={cp.style}
      onClick={() => {
        if (dragController.shouldSuppressClick()) return;
        onOpen();
      }}
      onPointerDown={onDragStart}
      title={time != null ? `${title} · ${timeLabel ?? ''}` : title}
    >
      {icon && <Icon name={icon} />}
      {!icon && <span className="dot" />}
      <span className="mchip__title">{title}</span>
      {timeLabel && <span className="mchip__time">{timeLabel}</span>}
    </button>
  );
}
