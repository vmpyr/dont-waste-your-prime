// Closed tasks (done/skipped) are historical records: never drag or resize them.
export interface DraggableLike {
  type?: string;
  kind?: string;
  status?: string | null;
}

export function isDraggableItem(item: DraggableLike): boolean {
  const kind = item.kind ?? item.type;
  return !(kind === 'task' && (item.status === 'done' || item.status === 'skipped'));
}
