// Timer derived tick state (`state/timer.ts`). Server data (task/entry) lives
// in TanStack Query; this store only tracks elapsed display and running flag.
import { create } from 'zustand';

interface TimerState {
  /** Epoch ms when the current running timer started (from the timer entry). */
  startedAt: number | null;
  taskId: string | null;
  tick: number;
  setTimer: (startedAt: number | null, taskId: string | null) => void;
  /** Bump on each elapsed second (drives useNow). */
  bump: () => void;
  clear: () => void;
}

export const useTimer = create<TimerState>((set) => ({
  startedAt: null,
  taskId: null,
  tick: 0,
  setTimer: (startedAt, taskId) => set({ startedAt, taskId }),
  bump: () => set((s) => ({ tick: s.tick + 1 })),
  clear: () => set({ startedAt: null, taskId: null, tick: 0 }),
}));