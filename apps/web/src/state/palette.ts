// Command palette state (`state/palette.ts`).
import { create } from 'zustand';

interface PaletteState {
  query: string;
  recent: string[];
  setQuery: (query: string) => void;
  pushRecent: (id: string) => void;
}

export const usePalette = create<PaletteState>((set) => ({
  query: '',
  recent: [],
  setQuery: (query) => set({ query }),
  pushRecent: (id) =>
    set((s) => ({ recent: [id, ...s.recent.filter((r) => r !== id)].slice(0, 5) })),
}));