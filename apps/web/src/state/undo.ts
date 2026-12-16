// Undo stack: last 20 {label, inverse}; Ctrl/⌘Z pops.
import { create } from 'zustand';

export interface UndoEntry {
  label: string;
  inverse: () => Promise<void> | void;
}

interface UndoState {
  entries: UndoEntry[];
  push: (entry: UndoEntry) => void;
  pop: () => UndoEntry | undefined;
  clear: () => void;
}

const MAX_UNDO = 20;

export const useUndo = create<UndoState>((set, get) => ({
  entries: [],
  push: (entry) =>
    set((state) => ({ entries: [...state.entries, entry].slice(-MAX_UNDO) })),
  pop: () => {
    const { entries } = get();
    if (entries.length === 0) return undefined;
    const entry = entries[entries.length - 1];
    set({ entries: entries.slice(0, -1) });
    return entry;
  },
  clear: () => set({ entries: [] }),
}));

/** Pop + run the last inverse; returns true when something was undone. */
export async function undoLast(): Promise<boolean> {
  const entry = useUndo.getState().pop();
  if (!entry) return false;
  await entry.inverse();
  return true;
}