// Drag session. Transient, never React-rendered per pointermove — the
// portal ghost updates via transform in rAF using the latest snapshot.
// Fields `from/to/taskId/durationMin/occurrenceKey` are the drop-range contract
// consumed by the drag-hint bands (updated at drag start and at drop).
import { create } from 'zustand';

export type DragKind = 'block' | 'resize' | 'sidebar' | 'month' | 'plan';

export interface DragState {
  kind: DragKind | null;
  itemId?: string;
  /** 'task' | 'event' — the calendar item being dragged. */
  itemType?: 'task' | 'event';
  /** Start instant of the dragged/resized item (ms). */
  anchor: number;
  /** Current pointer position during a move (ref, not state — see drag.ts usage). */
  dragging: boolean;
  /** Task (or event) id being dragged. */
  taskId?: string;
  /** Routine occurrence date or event occurrence key. */
  occurrenceKey?: string | null;
  /** Drop-range start instant (ms) — current hover position. */
  from?: number;
  /** Drop-range end instant (ms). */
  to?: number;
  /** Dragged duration in minutes. */
  durationMin?: number;
}

interface DragStore {
  session: DragState | null;
  start: (session: DragState) => void;
  end: () => void;
}

export const useDrag = create<DragStore>((set) => ({
  session: null,
  start: (session) => set({ session }),
  end: () => set({ session: null }),
}));
