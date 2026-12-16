// Only a shell-specific date-range label that @prime/core/format doesn't provide.
// Built on Temporal (the same foundation as @prime/core/time); everything else
// comes from `@prime/core/format`.
import type { LocalDate } from '@prime/contracts';

const MONTH_ABBR = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

function dateParts(date: LocalDate): { y: number; m: number; d: number } {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return { y, m, d };
}

/** "Dec 14 – 20, 2026" for a week range (top bar). */
export function formatDateRange(from: LocalDate, to: LocalDate): string {
  const f = dateParts(from);
  const t = dateParts(to);
  const fromLabel = `${MONTH_ABBR[f.m - 1] ?? ''} ${f.d}`;
  if (f.y === t.y && f.m === t.m) return `${fromLabel} – ${t.d}, ${t.y}`;
  if (f.y === t.y) return `${fromLabel} – ${MONTH_ABBR[t.m - 1] ?? ''} ${t.d}, ${t.y}`;
  return `${fromLabel} ${f.y} – ${MONTH_ABBR[t.m - 1] ?? ''} ${t.d}, ${t.y}`;
}