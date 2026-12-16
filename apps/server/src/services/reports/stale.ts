import type { Interval } from '@prime/contracts';
import type { ServiceCtx } from '../context.ts';

/** Merge overlapping intervals so one UPDATE covers a continuous span. */
function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = [...intervals].sort((a, b) => a.from - b.from);
  const out: Interval[] = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv.from <= last.to) {
      if (iv.to > last.to) last.to = iv.to;
    } else {
      out.push({ from: iv.from, to: iv.to });
    }
  }
  return out;
}

/**
 * Mark every stored report overlapping any of the given intervals as stale.
 * Called by the item-change hook (wire.ts) and by the report service itself
 * when a task is skipped via skip-remaining.
 */
export async function markReportsStale(ctx: ServiceCtx, intervals: Interval[]): Promise<void> {
  if (intervals.length === 0) return;
  for (const iv of mergeIntervals(intervals)) {
    await ctx.repos.weeklyReports.markStale(iv.from, iv.to);
  }
}
