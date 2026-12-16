// Suggest popover open state (owned by this feature). The SuggestHost renders
// the popover from this store; openSuggest is the public API used by the
// sidebar rows and the calendar context menu.
import { create } from 'zustand';

export interface SuggestRequest {
  taskId: string;
  anchorEl?: HTMLElement | null;
}

interface SuggestUiState {
  request: SuggestRequest | null;
  /** Slot hovered in the popover → ghost preview on the grid. */
  hoverGhost: { from: number; to: number } | null;
  open: (req: SuggestRequest) => void;
  close: () => void;
  setHoverGhost: (ghost: { from: number; to: number } | null) => void;
}

export const useSuggestUi = create<SuggestUiState>((set) => ({
  request: null,
  hoverGhost: null,
  open: (request) => set({ request, hoverGhost: null }),
  close: () => set({ request: null, hoverGhost: null }),
  setHoverGhost: (hoverGhost) => set({ hoverGhost }),
}));

export function openSuggest(taskId: string, anchorEl?: HTMLElement | null): void {
  useSuggestUi.getState().open({ taskId, anchorEl: anchorEl ?? null });
}
