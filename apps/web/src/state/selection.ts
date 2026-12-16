// Selection model: single selection of blocks/rows; Esc clears.
import { create } from 'zustand';

export type SelectionKind = 'task' | 'event' | 'block';

export interface Selection {
  kind: SelectionKind;
  id: string;
  occurrence?: string;
}

interface SelectionState {
  selection: Selection | null;
  select: (selection: Selection | null) => void;
  clear: () => void;
}

export const useSelection = create<SelectionState>((set) => ({
  selection: null,
  select: (selection) => set({ selection }),
  clear: () => set({ selection: null }),
}));