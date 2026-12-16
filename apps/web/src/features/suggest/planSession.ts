// Plan-review session data: proposals joined with task metadata for the
// proposals panel and ghost rendering. Review mode/ghosts/selected/rejected/
// exclusions live in state/plan.ts (URL + keyboard driven); this store only
// holds the computed rows.
import { create } from 'zustand';
import type { PaletteColor, PlanProposal, Quality, ReasonChip, UnfitReason } from '@prime/contracts';

export interface PlanRow {
  taskId: string;
  startAt: number;
  endAt: number;
  quality: Quality;
  reasons: ReasonChip[];
  title: string;
  color: PaletteColor;
  projectColor: PaletteColor | null;
  durationMin: number;
  routine: boolean;
}

export interface UnfitRow {
  taskId: string;
  title: string;
  reason: UnfitReason;
}

interface PlanSessionState {
  rows: PlanRow[];
  unfit: UnfitRow[];
  setResult: (rows: PlanRow[], unfit: UnfitRow[]) => void;
  reset: () => void;
}

export const usePlanSession = create<PlanSessionState>((set) => ({
  rows: [],
  unfit: [],
  setResult: (rows, unfit) => set({ rows, unfit }),
  reset: () => set({ rows: [], unfit: [] }),
}));

/** Placements for "accept selected": checked, not-rejected rows. */
export function acceptPlacements(
  rows: PlanRow[],
  selected: Set<string>,
  rejected: Set<string>,
): Array<{ taskId: string; startAt: number; endAt: number }> {
  return rows
    .filter((r) => selected.has(r.taskId) && !rejected.has(r.taskId))
    .map((r) => ({ taskId: r.taskId, startAt: r.startAt, endAt: r.endAt }));
}

/** Placements for "accept all": every non-rejected row. */
export function acceptAllPlacements(
  rows: PlanRow[],
  rejected: Set<string>,
): Array<{ taskId: string; startAt: number; endAt: number }> {
  return rows.filter((r) => !rejected.has(r.taskId)).map((r) => ({ taskId: r.taskId, startAt: r.startAt, endAt: r.endAt }));
}

export type { PlanProposal };
