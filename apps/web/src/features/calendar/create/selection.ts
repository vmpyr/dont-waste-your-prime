// Click-drag selection rectangle on the empty grid: minutes-of-day
// range within one day column, then the inline create popover opens beside it.
import { create } from 'zustand';

export interface GridSelection {
  date: string;
  /** Minutes-of-day (wall clock), normalized from < to. */
  fromMin: number;
  toMin: number;
}

interface SelectionState {
  sel: GridSelection | null;
  set: (sel: GridSelection | null) => void;
  clear: () => void;
}

export const useGridSelection = create<SelectionState>((set) => ({
  sel: null,
  set: (sel) => set({ sel }),
  clear: () => set({ sel: null }),
}));
