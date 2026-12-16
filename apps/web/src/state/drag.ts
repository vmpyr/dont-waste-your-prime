// Drag session. Transient, never React-rendered per pointermove — the
// portal ghost updates via transform in rAF using the latest snapshot.
import { create } from 'zustand';

export type DragKind = 'block' | 'resize' | 'sidebar' | 'month' | 'plan';

export interface DragState {
  kind: DragKind | null;
  itemId?: string;
  /** Start instant of the dragged/resized item (ms). */
  anchor: number;
  /** Current pointer position during a move (ref, not state — see drag.ts usage). */
  dragging: boolean;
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