// Week helpers for the reports feature: monday-anchored week math
// and the "Dec 7–13" / "Dec 7–13, 2026" labels used across list and view.
import type { LocalDate, Weekday } from '@prime/contracts';

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

/** Monday of the week containing `date`, honoring the user's week start. */
export function weekStartOf(date: LocalDate, weekStart: Weekday): LocalDate {
  const d = Temporal.PlainDate.from(date);
  const delta = (d.dayOfWeek - weekStart + 7) % 7;
  return d.subtract({ days: delta }).toString() as LocalDate;
}

/** The Sunday ending the week (`weekStart + 6 days`). */
export function weekEndOf(weekStart: LocalDate): LocalDate {
  return Temporal.PlainDate.from(weekStart).add({ days: 6 }).toString() as LocalDate;
}

/** "Dec 7–13" (or "Dec 28–Jan 3" across a month boundary). */
export function weekRangeLabel(weekStart: LocalDate): string {
  const from = Temporal.PlainDate.from(weekStart);
  const to = from.add({ days: 6 });
  const fromLabel = `${MONTHS[from.month - 1]} ${from.day}`;
  if (from.month === to.month) return `${fromLabel}–${to.day}`;
  return `${fromLabel}–${MONTHS[to.month - 1]} ${to.day}`;
}

/** "Dec 7–13, 2026" — report header title fragment. */
export function weekTitleLabel(weekStart: LocalDate): string {
  return `${weekRangeLabel(weekStart)}, ${Temporal.PlainDate.from(weekStart).year}`;
}
