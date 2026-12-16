// Plan review state: ghosts, selected, rejected, exclusions[taskId].
// "Not this time" is session-only; "Never here" is persisted via /suggest/reject.
import { create } from 'zustand';

export interface Ghost {
  taskId: string;
  startAt: number;
  endAt: number;
}

interface PlanState {
  reviewMode: boolean;
  scope: 'day' | 'week' | null;
  ghosts: Ghost[];
  /** Proposals per taskId (from POST /plan). */
  selected: Set<string>;
  rejected: Set<string>;
  /** Intervals excluded for a task during this session (never persisted). */
  exclusions: Record<string, Array<{ from: number; to: number }>>;

  startReview: (scope: 'day' | 'week') => void;
  endReview: () => void;
  setGhosts: (ghosts: Ghost[]) => void;
  toggleSelected: (taskId: string) => void;
  reject: (taskId: string) => void;
  unReject: (taskId: string) => void;
  addExclusion: (taskId: string, from: number, to: number) => void;
}

export const usePlan = create<PlanState>((set) => ({
  reviewMode: false,
  scope: null,
  ghosts: [],
  selected: new Set(),
  rejected: new Set(),
  exclusions: {},

  startReview: (scope) => set({ reviewMode: true, scope }),
  endReview: () =>
    set({ reviewMode: false, scope: null, ghosts: [], selected: new Set(), rejected: new Set(), exclusions: {} }),
  setGhosts: (ghosts) => set({ ghosts }),
  toggleSelected: (taskId) =>
    set((s) => {
      const next = new Set(s.selected);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return { selected: next };
    }),
  reject: (taskId) =>
    set((s) => {
      const next = new Set(s.rejected);
      next.add(taskId);
      return { rejected: next };
    }),
  unReject: (taskId) =>
    set((s) => {
      const next = new Set(s.rejected);
      next.delete(taskId);
      return { rejected: next };
    }),
  addExclusion: (taskId, from, to) =>
    set((s) => ({
      exclusions: {
        ...s.exclusions,
        [taskId]: [...(s.exclusions[taskId] ?? []), { from, to }],
      },
    })),
}));