// External drag sources: sidebar rows (schedule) and month chips
// (change day, keep time). Exported for the sidebar rows:
//
// const { onPointerDown } = useDragSource({ kind: 'task', task, color, projectColor });
// <div {...rowProps} onPointerDown={onPointerDown} />
import { useCallback } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { PaletteColor, TaskDTO } from '@prime/contracts';
import { calendarContext } from '../data.ts';
import { useSettings } from '../../../hooks/useQueries.ts';
import { dragController, type DragItemInfo, type DropResult } from './controller.ts';
import { useDropHandler } from './useDropHandler.ts';
import { useDragLabelFormatter } from './label.ts';
import { isDraggableItem } from './locked.ts';
import { sizeClass } from '../block/blockModel.ts';

export interface DragSourceConfig {
  kind: 'task' | 'month';
  task: TaskDTO;
  color?: PaletteColor;
  projectColor?: PaletteColor | null;
  /** Optional override of the drop handler. */
  onDrop?: (item: DragItemInfo, drop: DropResult) => void;
}

/**
 * Returns pointer handlers that start a calendar drag for an external row.
 * The default drop schedules the task at the target slot.
 */
export function useDragSource(config: DragSourceConfig): {
  onPointerDown: (e: ReactPointerEvent) => void;
} {
  const settings = useSettings().data;
  const ctx = calendarContext(settings);
  const dropFor = useDropHandler(ctx.tz, ctx.hour12);
  const formatLabel = useDragLabelFormatter(ctx.tz, ctx.hour12);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent) => {
      if (!isDraggableItem({ type: 'task', status: config.task.status })) return;
      // Let interactive children (buttons, links, inputs) handle their own
      // pointer events instead of starting a drag.
      const target = e.target as HTMLElement | null;
      const interactive = target?.closest('button, a, input, select, textarea, [data-no-drag]');
      if (interactive && interactive !== e.currentTarget) return;
      e.preventDefault();
      // Built inside the handler so Date.now() stays out of render.
      const t = config.task;
      const startAt = t.startAt ?? Date.now();
      const durationMin = t.estimateMin || 30;
      const item: DragItemInfo = {
        id: t.id,
        type: 'task',
        title: t.title,
        color: config.color ?? 'graphite',
        projectColor: config.projectColor ?? null,
        startAt,
        endAt: startAt + durationMin * 60000,
        durationMin,
        size: sizeClass(durationMin),
        routineId: t.routineId,
        occurrenceKey: t.occurrenceDate,
        status: t.status,
      };
      dragController.begin(e.nativeEvent, e.currentTarget as HTMLElement, {
        kind: config.kind === 'month' ? 'month' : 'schedule',
        item,
        formatLabel,
        onDrop: (drop) => (config.onDrop ? config.onDrop(item, drop) : dropFor(item, drop)),
      });
    },
    [config, dropFor, formatLabel],
  );

  return { onPointerDown };
}
