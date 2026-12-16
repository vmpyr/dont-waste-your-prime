import type { EventInstanceDTO, LocalDate, TimeZone, Weekday } from '@prime/contracts';
import { addDays, diffDays, expandDates, ordinal } from '@prime/core';
import type { EventDomain, EventOverrideDomain } from '../../repos/events.ts';

export interface InstanceInput {
  events: EventDomain[];
  /** eventId -> override rows (non-deleted). */
  overrides: Map<string, EventOverrideDomain[]>;
  from: LocalDate;
  to: LocalDate;
  /** Viewer TZ — floating/all-day instances resolve here. */
  tz: TimeZone;
  weekStart: Weekday;
}

/** Expand event occurrences in [from, to] with overrides applied. */
export function eventInstances(input: InstanceInput): EventInstanceDTO[] {
  const out: EventInstanceDTO[] = [];
  for (const ev of input.events) {
    const byKey = new Map((input.overrides.get(ev.id) ?? []).map((o) => [o.occurrenceKey, o]));
    if (ev.recurrence == null) {
      const inst = singleInstance(ev, byKey.get(ev.id), input);
      if (inst) out.push(inst);
    } else {
      const dates = expandDates(ev.recurrence, input.from, input.to, input.weekStart);
      for (const { date } of dates) {
        const inst = recurringInstance(ev, date, byKey.get(date), input);
        if (inst) out.push(inst);
      }
    }
  }
  return out;
}

function singleInstance(ev: EventDomain, ov: EventOverrideDomain | undefined, input: InstanceInput): EventInstanceDTO | null {
  const base = singleBaseTimes(ev, input.tz);
  if (!base) return null;
  const fromT = instantOf(input.from, input.tz);
  const toT = instantOf(addDays(input.to, 1), input.tz);
  if (base.startAt >= toT || base.endAt <= fromT) return null;
  return {
    key: ev.id,
    eventId: ev.id,
    spaceId: ev.spaceId,
    projectId: ev.projectId,
    title: ov?.patch.title ?? ev.title,
    notesMd: ov?.patch.notesMd ?? ev.notesMd,
    allDay: ev.allDay,
    floating: ev.floating,
    busy: ov?.patch.busy ?? ev.busy,
    startAt: ov?.patch.startAt ?? (ov?.patch.startLocal ? resolveLocal(ov.patch.startLocal, input.tz) : base.startAt),
    endAt: ov?.patch.endAt ?? (ov?.patch.endLocal ? resolveLocal(ov.patch.endLocal, input.tz) : base.endAt),
    startDate: ov?.patch.startDate ?? base.startDate,
    endDate: ov?.patch.endDate ?? base.endDate,
    recurring: false,
    sinceLabel: sinceLabel(ev, base.startDate ?? ev.startDate ?? ''),
    remindersMode: ev.remindersMode,
    reminders: ev.reminders,
    version: ev.version,
  };
}

function recurringInstance(
  ev: EventDomain,
  date: LocalDate,
  ov: EventOverrideDomain | undefined,
  input: InstanceInput,
): EventInstanceDTO | null {
  if (ov?.cancelled) return null;
  const base = resolveBaseTimes(ev, date, input.tz);
  if (!base) return null;
  const startDate = ov?.patch.startDate ?? base.startDate;
  const endDate = ov?.patch.endDate ?? base.endDate;
  const startAt = ov?.patch.startAt ?? (ov?.patch.startLocal ? resolveLocal(ov.patch.startLocal, input.tz) : base.startAt);
  const endAt = ov?.patch.endAt ?? (ov?.patch.endLocal ? resolveLocal(ov.patch.endLocal, input.tz) : base.endAt);
  return {
    key: `${ev.id}@${date}`,
    eventId: ev.id,
    spaceId: ev.spaceId,
    projectId: ev.projectId,
    title: ov?.patch.title ?? ev.title,
    notesMd: ov?.patch.notesMd ?? ev.notesMd,
    allDay: ev.allDay,
    floating: ev.floating,
    busy: ov?.patch.busy ?? ev.busy,
    startAt,
    endAt,
    startDate,
    endDate,
    recurring: true,
    sinceLabel: sinceLabel(ev, startDate ?? date),
    remindersMode: ev.remindersMode,
    reminders: ev.reminders,
    version: ev.version,
  };
}

interface ResolvedTimes {
  startAt: number;
  endAt: number;
  startDate: LocalDate | null;
  endDate: LocalDate | null;
}

/** Non-recurring event: resolve straight from the stored times/dates. */
function singleBaseTimes(ev: EventDomain, viewerTz: TimeZone): ResolvedTimes | null {
  if (ev.allDay) {
    if (ev.startDate == null) return null;
    const endDate = ev.endDate ?? ev.startDate;
    return {
      startAt: instantOf(ev.startDate, viewerTz),
      endAt: instantOf(addDays(endDate, 1), viewerTz),
      startDate: ev.startDate,
      endDate,
    };
  }
  if (ev.floating) {
    if (ev.startLocal == null || ev.endLocal == null) return null;
    return { startAt: resolveLocal(ev.startLocal, viewerTz), endAt: resolveLocal(ev.endLocal, viewerTz), startDate: null, endDate: null };
  }
  if (ev.startAt == null || ev.endAt == null) return null;
  return { startAt: ev.startAt, endAt: ev.endAt, startDate: null, endDate: null };
}

function resolveBaseTimes(ev: EventDomain, occurrenceDate: LocalDate, viewerTz: TimeZone): ResolvedTimes | null {
  if (ev.allDay) {
    if (ev.startDate == null) return null;
    const startDate = occurrenceDate;
    const duration = diffDays(ev.startDate, ev.endDate ?? ev.startDate);
    const endDate = addDays(startDate, duration);
    return {
      startAt: instantOf(startDate, viewerTz),
      endAt: instantOf(addDays(endDate, 1), viewerTz),
      startDate,
      endDate,
    };
  }
  if (ev.floating) {
    if (ev.startLocal == null || ev.endLocal == null) return null;
    const startT = timeOf(ev.startLocal);
    const endT = timeOf(ev.endLocal);
    const startAt = toInstantAt(occurrenceDate, startT, viewerTz);
    const endAt = endT <= startT ? toInstantAt(addDays(occurrenceDate, 1), endT, viewerTz) : toInstantAt(occurrenceDate, endT, viewerTz);
    return { startAt, endAt, startDate: null, endDate: null };
  }
  if (ev.startAt == null || ev.endAt == null) return null;
  // Non-floating timed: recurrence anchored to wall clock in the creator's TZ.
  const tz = ev.tz || viewerTz;
  const startT = localTimeOf(ev.startAt, tz);
  const endT = localTimeOf(ev.endAt, tz);
  const startAt = toInstantAt(occurrenceDate, startT, tz);
  const endAt = endT <= startT ? toInstantAt(addDays(occurrenceDate, 1), endT, tz) : toInstantAt(occurrenceDate, endT, tz);
  return { startAt, endAt, startDate: null, endDate: null };
}

function sinceLabel(ev: EventDomain, occDate: LocalDate): string | null {
  if (ev.sinceYear == null || ev.sinceLabel == null || !occDate) return null;
  const n = Number(occDate.slice(0, 4)) - ev.sinceYear;
  if (n < 1) return null;
  return ev.sinceLabel === 'turns' ? `${ev.title} turns ${n}` : `${ordinal(n)} anniversary · ${ev.title}`;
}

function instantOf(date: LocalDate, tz: TimeZone): number {
  return toInstantAt(date, '00:00', tz);
}

function toInstantAt(date: LocalDate, time: string, tz: TimeZone): number {
  return Temporal.PlainDateTime.from(`${date}T${time}`)
    .toZonedDateTime(tz, { disambiguation: 'compatible' })
    .epochMilliseconds;
}

function resolveLocal(ldt: string, tz: TimeZone): number {
  return Temporal.PlainDateTime.from(ldt).toZonedDateTime(tz, { disambiguation: 'compatible' }).epochMilliseconds;
}

function timeOf(ldt: string): string {
  return ldt.slice(11, 16);
}

function localTimeOf(t: number, tz: TimeZone): string {
  return Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz).toPlainTime().toString().slice(0, 5);
}
