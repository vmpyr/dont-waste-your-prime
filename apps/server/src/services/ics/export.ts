import type { EventOverride, EpochMs, LocalDate, RecurrenceRule, Weekday } from '@prime/contracts';
import type { EventDomain } from '../../repos/events.ts';
import type { TaskDomain } from '../../repos/tasks.ts';
import type { ServiceCtx } from '../context.ts';

const CRLF = '\r\n';
const DAY_NAMES: Record<Weekday, string> = { 1: 'MO', 2: 'TU', 3: 'WE', 4: 'TH', 5: 'FR', 6: 'SA', 7: 'SU' };
const NTH: Record<1 | 2 | 3 | 4 | -1, string> = { 1: '', 2: '2', 3: '3', 4: '4', [-1]: '-1' };

export const ICS_WINDOW_MS = { past: 90 * 86400000, future: 365 * 86400000 };

/** RFC 5545 UTC date-time `YYYYMMDDTHHMMSSZ`. */
function utcText(epochMs: EpochMs): string {
  return Temporal.Instant.fromEpochMilliseconds(epochMs)
    .toZonedDateTimeISO('UTC')
    .toString({ smallestUnit: 'second' })
    .replace(/[-:]/g, '')
    .replace('.000000000', '');
}

/** Floating local date-time `YYYYMMDDTHHMMSS` (no Z, no TZID). */
function localDtText(local: string): string {
  return `${local.replace(/[-:]/g, '').slice(0, 15)}00`;
}

function dateText(date: LocalDate): string {
  return date.replace(/-/g, '');
}

function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold content lines at 75 octets with CRLF + space (RFC 5545 line folding). */
export function foldCalendar(text: string): string {
  const out: string[] = [];
  for (const line of text.split(CRLF)) {
    if (line.length <= 75) {
      out.push(line);
    } else {
      let rest = line;
      out.push(rest.slice(0, 75));
      rest = rest.slice(75);
      while (rest.length > 74) {
        out.push(` ${rest.slice(0, 74)}`);
        rest = rest.slice(74);
      }
      if (rest.length > 0) out.push(` ${rest}`);
    }
  }
  return out.join(CRLF);
}

function rruleOf(rule: RecurrenceRule): string {
  const parts = [`FREQ=${rule.freq.toUpperCase()}`];
  if (rule.interval > 1) parts.push(`INTERVAL=${rule.interval}`);
  if (rule.freq === 'weekly' && rule.rows && rule.rows.length > 0) {
    const wds = [...new Set(rule.rows.flatMap((r) => r.weekdays))].sort((a, b) => a - b);
    parts.push(`BYDAY=${wds.map((w) => DAY_NAMES[w]).join(',')}`);
  } else if (rule.freq === 'monthly') {
    if (rule.monthly?.mode === 'day') parts.push(`BYMONTHDAY=${rule.monthly.day}`);
    else if (rule.monthly?.mode === 'nth') parts.push(`BYDAY=${NTH[rule.monthly.nth]}${DAY_NAMES[rule.monthly.weekday]}`);
  } else if (rule.freq === 'yearly' && rule.yearly) {
    parts.push(`BYMONTH=${rule.yearly.month}`);
    parts.push(`BYMONTHDAY=${rule.yearly.day}`);
  }
  if (rule.ends.type === 'after') parts.push(`COUNT=${rule.ends.count}`);
  else if (rule.ends.type === 'on') parts.push(`UNTIL=${dateText(rule.ends.date)}T235959Z`);
  return parts.join(';');
}

interface DtShape {
  valueDate: boolean;
  /** raw value text (already formatted, no VALUE= param). */
  text: string;
}

function dtShape(ev: EventDomain, which: 'start' | 'end'): DtShape {
  if (ev.allDay) {
    const date = which === 'start' ? ev.startDate : ev.endDate ?? ev.startDate;
    return { valueDate: true, text: date ? dateText(date) : '' };
  }
  if (ev.floating) {
    const local = which === 'start' ? ev.startLocal : ev.endLocal;
    return { valueDate: false, text: local ? localDtText(local) : '' };
  }
  const at = which === 'start' ? ev.startAt : ev.endAt;
  return { valueDate: false, text: at != null ? utcText(at) : '' };
}

function pushDt(lines: string[], name: string, shape: DtShape): void {
  if (!shape.text) return;
  lines.push(`${name}${shape.valueDate ? ';VALUE=DATE' : ''}:${shape.text}`);
}

/** Hand-written VCALENDAR for one user: events + scheduled tasks. */
export async function renderIcsFeed(
  ctx: ServiceCtx,
  opts: { now?: EpochMs; materialize?: (routineId: string, to: LocalDate) => Promise<void> } = {},
): Promise<string> {
  const now = opts.now ?? ctx.clock.now();
  const from = now - ICS_WINDOW_MS.past;
  const to = now + ICS_WINDOW_MS.future;

  if (opts.materialize) {
    const routines = await ctx.repos.routines.list();
    const toDate = Temporal.Instant.fromEpochMilliseconds(to).toZonedDateTimeISO('UTC').toPlainDate().toString();
    for (const r of routines) await opts.materialize(r.id, toDate);
  }

  const [events, tasks] = await Promise.all([ctx.repos.events.list(), ctx.repos.tasks.list()]);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//prime//dont-waste-your-prime//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Prime',
  ];

  for (const ev of events) {
    const overrides = await ctx.repos.events.overrides().listForEvent(ev.id);
    appendEvent(lines, ev, overrides, now, from, to);
  }
  for (const t of tasks) {
    if (t.startAt == null || t.endAt == null) continue;
    if (t.startAt < from || t.startAt >= to) continue;
    appendTask(lines, t, now);
  }

  lines.push('END:VCALENDAR');
  return foldCalendar(lines.join(CRLF)) + CRLF;
}

function appendEvent(
  lines: string[],
  ev: EventDomain,
  overrides: EventOverride[],
  now: EpochMs,
  from: EpochMs,
  to: EpochMs,
): void {
  const uid = ev.icsUid ?? `event-${ev.id}@prime`;
  const cancelled = overrides.filter((o) => o.cancelled);
  const patched = overrides.filter(
    (o) => !o.cancelled && o.patch && (o.patch.startAt != null || o.patch.startLocal != null || o.patch.startDate != null),
  );

  if (ev.recurrence != null) {
    const exdates = [...(ev.recurrence.exceptions ?? [])];
    for (const o of cancelled) if (!exdates.includes(o.occurrenceKey)) exdates.push(o.occurrenceKey);
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${uid}`);
    lines.push(`DTSTAMP:${utcText(now)}`);
    pushDt(lines, 'DTSTART', dtShape(ev, 'start'));
    pushDt(lines, 'DTEND', dtShape(ev, 'end'));
    lines.push(`RRULE:${rruleOf(ev.recurrence)}`);
    const shape = dtShape(ev, 'start');
    for (const d of exdates) {
      if (shape.valueDate) lines.push(`EXDATE;VALUE=DATE:${dateText(d)}`);
      else lines.push(`EXDATE:${dateText(d)}T000000${ev.floating ? '' : 'Z'}`);
    }
    lines.push(`SUMMARY:${escapeText(ev.title)}`);
    lines.push('CATEGORIES:event');
    lines.push('STATUS:CONFIRMED');
    lines.push('END:VEVENT');
    for (const o of patched) appendOverride(lines, ev, uid, o, now);
    return;
  }

  // Non-recurring: keep only instances inside the window.
  const inWindow = ev.allDay
    ? ev.startDate != null &&
      ev.startDate <= Temporal.Instant.fromEpochMilliseconds(to).toZonedDateTimeISO('UTC').toPlainDate().toString() &&
      (ev.endDate ?? ev.startDate) >= Temporal.Instant.fromEpochMilliseconds(from).toZonedDateTimeISO('UTC').toPlainDate().toString()
    : ev.startAt != null && ev.startAt >= from && ev.startAt < to;
  if (!inWindow) return;

  lines.push('BEGIN:VEVENT');
  lines.push(`UID:${uid}`);
  lines.push(`DTSTAMP:${utcText(now)}`);
  pushDt(lines, 'DTSTART', dtShape(ev, 'start'));
  pushDt(lines, 'DTEND', dtShape(ev, 'end'));
  lines.push(`SUMMARY:${escapeText(ev.title)}`);
  lines.push('CATEGORIES:event');
  lines.push('STATUS:CONFIRMED');
  lines.push('END:VEVENT');
}

/** Patched single occurrence — RECURRENCE-ID + patched times (all-day DATE form). */
function appendOverride(lines: string[], ev: EventDomain, uid: string, o: EventOverride, now: EpochMs): void {
  const startShape = overrideShape(ev, o, 'start');
  const endShape = overrideShape(ev, o, 'end');
  if (!startShape.text) return;
  lines.push('BEGIN:VEVENT');
  lines.push(`UID:${uid}`);
  lines.push(`DTSTAMP:${utcText(now)}`);
  lines.push(`RECURRENCE-ID;VALUE=DATE:${dateText(o.occurrenceKey)}`);
  pushDt(lines, 'DTSTART', startShape);
  pushDt(lines, 'DTEND', endShape);
  lines.push(`SUMMARY:${escapeText(o.patch.title ?? ev.title)}`);
  lines.push('CATEGORIES:event');
  lines.push('STATUS:CONFIRMED');
  lines.push('END:VEVENT');
}

function overrideShape(ev: EventDomain, o: EventOverride, which: 'start' | 'end'): DtShape {
  const p = o.patch;
  if (ev.allDay) {
    const date = which === 'start' ? p.startDate : (p.endDate ?? p.startDate ?? ev.startDate);
    return { valueDate: true, text: date ? dateText(date) : '' };
  }
  if (ev.floating) {
    const local = which === 'start' ? p.startLocal : p.endLocal;
    return { valueDate: false, text: local ? localDtText(local) : '' };
  }
  const at = which === 'start' ? p.startAt : p.endAt;
  return { valueDate: false, text: at != null ? utcText(at) : '' };
}

function appendTask(lines: string[], t: TaskDomain, now: EpochMs): void {
  lines.push('BEGIN:VEVENT');
  lines.push(`UID:task-${t.id}@prime`);
  lines.push(`DTSTAMP:${utcText(now)}`);
  lines.push(`DTSTART:${utcText(t.startAt as number)}`);
  lines.push(`DTEND:${utcText(t.endAt as number)}`);
  lines.push(`SUMMARY:${escapeText(t.status === 'done' ? `[✓] ${t.title}` : t.title)}`);
  lines.push('CATEGORIES:task');
  lines.push(`STATUS:${t.status === 'done' ? 'CONFIRMED' : 'TENTATIVE'}`);
  lines.push('END:VEVENT');
}
