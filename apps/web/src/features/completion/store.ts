// Completion/skip open state (owned by this feature). The CompletionHost renders
// the popover/sheet from this store; openCompletion/openSkip are the public API.
import { create } from 'zustand';

export interface CompletionRequest {
  taskId: string;
  anchorEl?: HTMLElement | null;
  /** True when opened from the timer (Started prefilled from the timer entry). */
  fromTimer?: boolean;
}

export interface SkipRequest {
  taskId: string;
  anchorEl?: HTMLElement | null;
}

interface CompletionUiState {
  completion: CompletionRequest | null;
  skip: SkipRequest | null;
  openCompletion: (req: CompletionRequest) => void;
  openSkip: (req: SkipRequest) => void;
  close: () => void;
}

export const useCompletionUi = create<CompletionUiState>((set) => ({
  completion: null,
  skip: null,
  openCompletion: (completion) => set({ completion, skip: null }),
  openSkip: (skip) => set({ skip, completion: null }),
  close: () => set({ completion: null, skip: null }),
}));

export function openCompletion(taskId: string, anchorEl?: HTMLElement | null, opts?: { fromTimer?: boolean }): void {
  useCompletionUi.getState().openCompletion({ taskId, anchorEl: anchorEl ?? null, fromTimer: opts?.fromTimer });
}

export function openSkip(taskId: string, anchorEl?: HTMLElement | null): void {
  useCompletionUi.getState().openSkip({ taskId, anchorEl: anchorEl ?? null });
}
