// Build a drag payload from a laid-out day block.
import type { DayBlock } from '../data.ts';
import { sizeClass } from '../block/blockModel.ts';
import type { DragItemInfo } from './controller.ts';

export function toDragItem(block: DayBlock): DragItemInfo {
  const durationMin = Math.max(1, Math.round((block.to - block.from) / 60000));
  return {
    id: block.item.id,
    type: block.item.type,
    title: block.item.title,
    color: block.item.color,
    projectColor: block.item.projectColor,
    startAt: block.from,
    endAt: block.to,
    durationMin,
    size: sizeClass(durationMin),
    routineId: block.item.routineId,
    occurrenceKey: block.item.occurrenceKey,
    taskId: block.item.eventId,
    status: block.item.status,
  };
}
