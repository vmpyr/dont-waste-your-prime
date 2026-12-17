// Build the PATCH body for a single-occurrence event edit: only
// override-allowed fields that actually differ from the series (the server
// rejects series fields like recurrence/space on scope=this).
import type { EventDTO, LocalDate, LocalTime, TimeZone } from '@prime/contracts';

export interface OccurrenceDraft {
  title: string;
  notesMd: string;
  busy: boolean;
  allDay: boolean;
  floating: boolean;
  date: LocalDate | null;
  start: LocalTime;
  end: LocalTime;
}

function toInstant(date: LocalDate, time: LocalTime, tz: TimeZone): number {
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Temporal.ZonedDateTime.from({
    timeZone: tz,
    year: y,
    month: m,
    day: d,
    hour: hh,
    minute: mm,
  }).epochMilliseconds;
}

/** Override-allowed keys only, and only those that differ from the series. */
export function occurrenceOverridePatch(
  event: EventDTO,
  draft: OccurrenceDraft,
  tz: TimeZone,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (draft.title !== event.title) out.title = draft.title;
  if (draft.notesMd !== event.notesMd) out.notesMd = draft.notesMd;
  if (draft.busy !== event.busy) out.busy = draft.busy;
  if (event.allDay) {
    if (draft.date !== event.startDate) out.startDate = draft.date;
    if (draft.date !== event.endDate) out.endDate = draft.date;
  } else if (event.floating) {
    const sl = draft.date != null ? `${draft.date}T${draft.start}` : null;
    const el = draft.date != null ? `${draft.date}T${draft.end}` : null;
    if (sl !== event.startLocal) out.startLocal = sl;
    if (el !== event.endLocal) out.endLocal = el;
  } else {
    const startAt = draft.date != null ? toInstant(draft.date, draft.start, tz) : null;
    const endAt = draft.date != null ? toInstant(draft.date, draft.end, tz) : null;
    if (startAt !== event.startAt) out.startAt = startAt;
    if (endAt !== event.endAt) out.endAt = endAt;
  }
  return out;
}