// Pure formatting helpers for report numbers (percentages, deltas, heatmap
// levels). i18n-aware strings live in the components; these stay numeric.

/** "78%" from a 0..1 fraction; "—" when null. */
export function pct(frac: number | null): string {
  if (frac == null) return '—';
  return `${Math.round(frac * 100)}%`;
}

/** Whole-point completion delta between two 0..1 fractions, or null. */
export function deltaPts(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null) return null;
  return Math.round((current - previous) * 100);
}

/** "×1.44" ratio label for estimation items. */
export function ratioLabel(ratio: number): string {
  return `×${ratio.toFixed(2)}`;
}

/** 5-step heatmap level for a cell's completed minutes (0 → empty cell). */
export function heatLevel(min: number): 0 | 2 | 3 | 4 | 5 {
  if (min <= 0) return 0;
  if (min <= 15) return 2;
  if (min <= 30) return 3;
  if (min <= 45) return 4;
  return 5;
}

/** Day-zone hours rendered as heatmap columns (07–23). */
export const HEAT_HOURS: readonly number[] = Array.from({ length: 17 }, (_, i) => 7 + i);

/** Slice a 7×24 heatmap array into rows limited to the day-zone hours. */
export function heatRows(heatmap: readonly number[]): number[][] {
  return Array.from({ length: 7 }, (_, row) =>
    HEAT_HOURS.map((h) => heatmap[row * 24 + h] ?? 0),
  );
}
