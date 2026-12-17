// Resolves a calendar grid's day-column elements for the drag controller.
// The day columns are wrapped in `display: contents` spacer divs with no box
// of their own (`getBoundingClientRect()` is all zeros), so drop coordinates
// must resolve to the inner `.cal__col[data-date]` element instead.
import type { LocalDate } from '@prime/contracts';

export function dropColumnElement(body: HTMLElement | null, date: LocalDate): HTMLElement | null {
  return body?.querySelector<HTMLElement>(`.cal__col[data-date="${date}"]`) ?? null;
}

export function dropColumns(body: HTMLElement | null, dates: LocalDate[]): Array<{ date: LocalDate; el: HTMLElement | null }> {
  return dates.map((date) => ({ date, el: dropColumnElement(body, date) }));
}