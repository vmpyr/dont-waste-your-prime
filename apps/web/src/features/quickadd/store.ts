// Quick-add open + prefill state . The palette "Create task 'xyz'" path uses
// openWith to prefill the title; the shell quick-add button only flips `useUi`.
import { create } from 'zustand';
import { useUi } from '../../state/ui.ts';

interface QuickAddState {
  prefill: string;
  openWith: (prefill?: string) => void;
  clearPrefill: () => void;
}

export const useQuickAdd = create<QuickAddState>((set) => ({
  prefill: '',
  openWith: (prefill = '') => {
    useUi.getState().setQuickAddOpen(true);
    set({ prefill });
  },
  clearPrefill: () => set({ prefill: '' }),
}));
