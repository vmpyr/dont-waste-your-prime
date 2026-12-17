import { createHash, randomUUID } from 'node:crypto';
import ICAL from 'ical.js';
import type { LocalDate, RecurrenceRule, Weekday } from '@prime/contracts';
import { ApiError, RecurrenceRuleSchema } from '@prime/contracts';
import { addDays, toInstant } from '@prime/core';
import { dataioRepo } from '../../repos/dataio.ts';
import { repos } from '../../repos/index.ts';
import type { EventPatch } from '../../repos/events.ts';
import type { ServiceCtx } from '../context.ts';

/** Uploads are bounded by the route; parsing/import caps protect the engine. */
export const MAX_ICS_VEVENTS = 5000;
export const MAX_ICS_EXPAND_ROWS = 20_000;
export const MAX_ICS_MASTER_EXPAND = 2000;
export const ICS_IMPORT_TIME_BUDGET_MS = 10_000;

const DAY_TO_WEEKDAY: Record<string, Weekday> = {
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
  SU: 7,
};

interface TimeLike {
  isDate: boolean;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  toUnixTime(): number;
}

interface ComponentLike {
  getFirstPropertyValue(name: string): unknown;
  getFirstProperty(name: string): PropertyLike | null;
  getAllProperties(name: string): Array<{ getValues(): unknown[] }>;
}

interface PropertyLike {
  getFirstValue(): TimeLike;
  getParameter(key: string): string | null;
}

export interface RawIcsEvent {
  uid: string | null;
  title: string;
  allDay: boolean;
  floating: boolean;
  tzid: string | null;
  startDate: LocalDate | null;
  endDate: LocalDate | null;
  startLocal: string | null;
  endLocal: string | null;
  startAt: number | null;
  endAt: number | null;
  recurrence: RecurrenceRule | null;
  /** RRULE exists but is not representable — expand into single events. */
  expand: boolean;
  recurrenceId: LocalDate | null;
  cancelled: boolean;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function timeToLocalDate(t: TimeLike): LocalDate {
  return `${t.year}-${pad(t.month)}-${pad(t.day)}`;
}

function timeToLocalDateTime(t: TimeLike): string {
  return `${timeToLocalDate(t)}T${pad(t.hour)}:${pad(t.minute)}`;
}

function timeToEpoch(t: TimeLike): number {
  return t.toUnixTime() * 1000;
}

function dtValue(
  comp: ComponentLike,
  name: string,
): { time: TimeLike | null; isDate: boolean; tzid: string | null; zoneIsUtc: boolean } {
  const prop = comp.getFirstProperty(name);
  if (!prop) return { time: null, isDate: false, tzid: null, zoneIsUtc: false };
  const time = prop.getFirstValue();
  const isDate = time.isDate;
  const tzid = prop.getParameter('tzid');
  const zoneIsUtc = (time as unknown as { zone?: { tzid?: string | null } }).zone?.tzid === 'UTC';
  return { time, isDate, tzid, zoneIsUtc };
}

/** Extract one VEVENT into a neutral shape. */
function parseVevent(comp: ComponentLike): RawIcsEvent | null {
  const dt = dtValue(comp, 'dtstart');
  if (!dt.time) return null;
  const allDay = dt.isDate;
  const floating = !allDay && dt.tzid == null && !dt.zoneIsUtc;

  const startDate = allDay ? timeToLocalDate(dt.time) : null;
  const startLocal = floating ? timeToLocalDateTime(dt.time) : null;
  const startAt = allDay
    ? null
    : floating
      ? toInstant(timeToLocalDate(dt.time), `${pad(dt.time.hour)}:${pad(dt.time.minute)}`, 'UTC')
      : timeToEpoch(dt.time);

  const de = dtValue(comp, 'dtend');
  let endAt: number | null = null;
  let endLocal: string | null = null;
  let endDate: LocalDate | null = null;
  if (de.time) {
    if (allDay) {
      // RFC 5545: DTEND is exclusive for all-day events.
      endDate = addDays(timeToLocalDate(de.time), -1);
    } else if (floating) {
      endLocal = timeToLocalDateTime(de.time);
      endAt = toInstant(
        timeToLocalDate(de.time),
        `${pad(de.time.hour)}:${pad(de.time.minute)}`,
        'UTC',
      );
    } else {
      endAt = timeToEpoch(de.time);
    }
  }
  if (allDay && endDate == null) endDate = startDate;

  const title = String(comp.getFirstPropertyValue('summary') ?? '');
  const uidRaw = comp.getFirstPropertyValue('uid');
  const uid = uidRaw == null ? null : normalizeUid(String(uidRaw));
  const status = String(comp.getFirstPropertyValue('status') ?? '').toUpperCase();

  const rid = dtValue(comp, 'recurrence-id');
  const recurrenceId = rid.time ? timeToLocalDate(rid.time) : null;

  let recurrence: RecurrenceRule | null = null;
  let expand = false;
  const rruleProp = comp.getFirstProperty('rrule');
  if (rruleProp) {
    const mapped = mapRrule(
      rruleProp.getFirstValue(),
      allDay ? (startDate as string) : timeToLocalDate(dt.time),
    );
    if (mapped) {
      // Contract-validate the mapped rule so impossible patterns (e.g. yearly
      // Feb 30, startsOn outside 1970..2200) never reach expandDates.
      const check = RecurrenceRuleSchema.safeParse(mapped);
      if (check.success) recurrence = check.data;
      else expand = true;
    } else {
      expand = true;
    }
  }

  const exdates: LocalDate[] = [];
  for (const prop of comp.getAllProperties('exdate')) {
    for (const v of prop.getValues() as unknown as TimeLike[]) {
      exdates.push(timeToLocalDate(v));
    }
  }
  if (recurrence) recurrence = { ...recurrence, exceptions: exdates.slice(0, 1000) };

  return {
    uid,
    title,
    allDay,
    floating,
    tzid: allDay ? null : dt.tzid,
    startDate,
    endDate,
    startLocal,
    endLocal,
    startAt,
    endAt,
    recurrence,
    expand,
    recurrenceId,
    cancelled: status === 'CANCELLED',
  };
}

/** Map an ICAL.Recur to a RecurrenceRule; null when not representable. */
function mapRrule(raw: unknown, dtstartDate: LocalDate): RecurrenceRule | null {
  const r = raw as {
    freq?: string;
    interval?: number;
    count?: number | null;
    until?: TimeLike | null;
    parts?: Record<string, unknown>;
  };
  const freq = (r.freq ?? '').toLowerCase();
  if (freq !== 'daily' && freq !== 'weekly' && freq !== 'monthly' && freq !== 'yearly') return null;
  const parts = r.parts ?? {};
  const interval = Number(r.interval ?? parts.INTERVAL ?? 1) || 1;
  const ends =
    r.count != null
      ? { type: 'after' as const, count: Number(r.count) }
      : r.until
        ? { type: 'on' as const, date: timeToLocalDate(r.until) }
        : { type: 'never' as const };
  const exceptions: LocalDate[] = [];
  const base = { interval, startsOn: dtstartDate, ends, exceptions };

  if (freq === 'daily') return { preset: 'daily', freq: 'daily', ...base };
  if (freq === 'weekly') {
    const byday = normalizeByDay(parts.BYDAY);
    const weekdays = byday.map((d) => DAY_TO_WEEKDAY[d]).filter((w): w is Weekday => w != null);
    if (weekdays.length === 0) return null;
    return { preset: 'weekly', freq: 'weekly', rows: [{ weekdays, slots: [] }], ...base };
  }
  if (freq === 'monthly') {
    const byday = normalizeByDay(parts.BYDAY);
    const bymonthday = firstNumber(parts.BYMONTHDAY);
    if (byday.length === 1) {
      const m = /^(-?\d)?(MO|TU|WE|TH|FR|SA|SU)$/i.exec(byday[0] ?? '');
      if (m) {
        const nth = m[1] ? Number(m[1]) : 1;
        const wd = m[2] ? DAY_TO_WEEKDAY[m[2].toUpperCase()] : null;
        if (wd != null && [1, 2, 3, 4, -1].includes(nth)) {
          return {
            preset: 'monthly_nth',
            freq: 'monthly',
            monthly: { mode: 'nth', nth: nth as 1 | 2 | 3 | 4 | -1, weekday: wd },
            ...base,
          };
        }
        return null;
      }
    }
    if (bymonthday != null && bymonthday >= 1 && bymonthday <= 31) {
      return {
        preset: 'monthly_day',
        freq: 'monthly',
        monthly: { mode: 'day', day: bymonthday },
        ...base,
      };
    }
    return null;
  }
  const d = Temporal.PlainDate.from(dtstartDate);
  const month = firstNumber(parts.BYMONTH) ?? d.month;
  const day = firstNumber(parts.BYMONTHDAY) ?? d.day;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { preset: 'yearly', freq: 'yearly', yearly: { month, day }, ...base };
}

function normalizeByDay(v: unknown): string[] {
  if (v == null) return [];
  if (Array.isArray(v)) return v.map((x) => String(x).toUpperCase());
  return [String(v).toUpperCase()];
}

function firstNumber(v: unknown): number | null {
  if (v == null) return null;
  if (Array.isArray(v)) return Number(v[0]) || null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** UID must be a printable ASCII token (RFC 5545) — otherwise hash it so a
 * third-party file can never inject control characters into exported feeds. */
function normalizeUid(uid: string): string {
  if (/^[\x21-\x7E]{1,255}$/.test(uid)) return uid;
  return createHash('sha256').update(uid).digest('hex').slice(0, 40);
}

interface ParsedComponent {
  event: RawIcsEvent;
  component: ComponentLike;
}

/** Parse a VCALENDAR text; keeps components for unrepresentable-rule expansion. */
function parseIcs(text: string): ParsedComponent[] {
  const jcal = ICAL.parse(text);
  const root = new ICAL.Component(jcal);
  const out: ParsedComponent[] = [];
  for (const comp of root.getAllSubcomponents('vevent')) {
    if (out.length >= MAX_ICS_VEVENTS) {
      throw new ApiError('validation', `ICS file exceeds the ${MAX_ICS_VEVENTS} VEVENT limit`);
    }
    const like = comp as unknown as ComponentLike;
    const event = parseVevent(like);
    if (event) out.push({ event, component: like });
  }
  return out;
}

export function parseIcsFeed(text: string): RawIcsEvent[] {
  return parseIcs(text).map((p) => p.event);
}

export interface IcsPreviewResult {
  count: number;
  sample: Array<{
    title: string;
    allDay: boolean;
    floating: boolean;
    startDate: LocalDate | null;
    startAt: number | null;
    endAt: number | null;
  }>;
}

/** `POST /import/ics/preview` — count master events + up to 3 samples. */
export function previewIcs(text: string): IcsPreviewResult {
  const masters = parseIcsFeed(text).filter((e) => e.recurrenceId == null);
  return {
    count: masters.length,
    sample: masters.slice(0, 3).map((e) => ({
      title: e.title,
      allDay: e.allDay,
      floating: e.floating,
      startDate: e.startDate,
      startAt: e.startAt,
      endAt: e.endAt,
    })),
  };
}

/** Expand an unrepresentable RRULE into single occurrences (−1y → +2y). */
function expandComponent(
  comp: ComponentLike,
  fromMs: number,
  toMs: number,
  limit = 2000,
): TimeLike[] {
  const dtstartProp = comp.getFirstProperty('dtstart');
  if (!dtstartProp) return [];
  const expansion = new ICAL.RecurExpansion({
    component: comp as unknown as ICAL.Component,
    dtstart: dtstartProp.getFirstValue() as unknown as ICAL.Time,
  });
  const out: TimeLike[] = [];
  for (let i = 0; i < limit; i++) {
    const t = expansion.next();
    if (!t) break;
    const ms = timeToEpoch(t);
    if (ms >= fromMs && ms <= toMs) out.push(t);
    if (ms > toMs) break;
  }
  return out;
}

function patchFor(ev: RawIcsEvent): EventPatch {
  const patch: EventPatch = {};
  if (ev.allDay) {
    if (ev.startDate) patch.startDate = ev.startDate;
    if (ev.endDate) patch.endDate = ev.endDate;
  } else if (ev.floating) {
    if (ev.startLocal) patch.startLocal = ev.startLocal;
    if (ev.endLocal) patch.endLocal = ev.endLocal;
  } else {
    if (ev.startAt != null) patch.startAt = ev.startAt;
    if (ev.endAt != null) patch.endAt = ev.endAt;
  }
  return patch;
}

/** `POST /import/ics` — import a stored preview file into a space (dedupe by ics_uid). */
export async function importIcsFeed(
  ctx: ServiceCtx,
  text: string,
  spaceId: string,
): Promise<{ imported: number }> {
  const space = await ctx.repos.spaces.find(spaceId);
  if (!space) throw new ApiError('not_found', 'Space not found');
  if (space.archivedAt != null)
    throw new ApiError('validation', 'Cannot import into an archived space');

  const parsed = parseIcs(text);
  const now = ctx.clock.now();
  const expandFrom = now - 365 * 86400000;
  const expandTo = now + 2 * 365 * 86400000;
  const deadline = now + ICS_IMPORT_TIME_BUDGET_MS;

  const groups = new Map<string, ParsedComponent[]>();
  for (const p of parsed) {
    const uid = p.event.uid ?? `no-uid-${p.event.title}-${p.event.startDate ?? p.event.startAt}`;
    const list = groups.get(uid) ?? [];
    list.push(p);
    groups.set(uid, list);
  }

  const settings = await ctx.repos.settings.get();
  const currentYear = Temporal.Instant.fromEpochMilliseconds(now)
    .toZonedDateTimeISO(settings.timezone)
    .toPlainDate().year;

  let imported = 0;
  let insertedRows = 0;
  await ctx.db.transaction().execute(async (trx) => {
    const repo = dataioRepo({ db: trx, userId: ctx.userId });
    const eventRepo = repos({ db: trx, userId: ctx.userId }).events;

    for (const [uid, items] of groups) {
      if (ctx.clock.now() > deadline) {
        throw new ApiError('validation', 'ICS import exceeded its time budget; try a smaller file');
      }
      const master =
        items.find((p) => p.event.recurrenceId == null && !p.event.cancelled) ?? items[0];
      if (!master) continue;
      const overrides = items.filter((p) => p.event.recurrenceId != null);

      if (master.event.expand) {
        // Unrepresentable/invalid rule — expand into single events (capped).
        const times = expandComponent(
          master.component,
          expandFrom,
          expandTo,
          MAX_ICS_MASTER_EXPAND,
        );
        for (const t of times) {
          if (insertedRows >= MAX_ICS_EXPAND_ROWS) {
            throw new ApiError(
              'validation',
              `ICS import exceeds the ${MAX_ICS_EXPAND_ROWS} generated-row limit`,
            );
          }
          const raw = {
            ...master.event,
            startAt: master.event.allDay ? null : timeToEpoch(t),
            startDate: master.event.allDay ? timeToLocalDate(t) : null,
            startLocal: master.event.floating ? timeToLocalDateTime(t) : null,
          };
          await insertEvent(repo, raw, spaceId, uid, settings.timezone, currentYear);
          insertedRows++;
        }
        imported += times.length > 0 ? 1 : 0;
        continue;
      }

      if (insertedRows >= MAX_ICS_EXPAND_ROWS) {
        throw new ApiError(
          'validation',
          `ICS import exceeds the ${MAX_ICS_EXPAND_ROWS} generated-row limit`,
        );
      }
      const existingId = await repo.findEventByIcsUid(spaceId, uid);
      if (existingId) {
        const patch = patchFor(master.event);
        const ev = await eventRepo.update(existingId, patch);
        if (ev) {
          for (const o of overrides) {
            await eventRepo.overrides().upsert({
              eventId: existingId,
              occurrenceKey: o.event.recurrenceId as string,
              cancelled: o.event.cancelled,
              patch: o.event.cancelled ? {} : (patchFor(o.event) as Record<string, unknown>),
            });
          }
        }
      } else {
        const id = await insertEvent(
          repo,
          master.event,
          spaceId,
          uid,
          settings.timezone,
          currentYear,
        );
        insertedRows++;
        for (const o of overrides) {
          await repo.insertEventOverride({
            id: randomUUID(),
            eventId: id,
            occurrenceKey: o.event.recurrenceId as string,
            cancelled: o.event.cancelled,
            patch: o.event.cancelled ? {} : (patchFor(o.event) as Record<string, unknown>),
          });
        }
      }
      imported++;
    }
  });
  return { imported };
}

async function insertEvent(
  repo: ReturnType<typeof dataioRepo>,
  raw: RawIcsEvent,
  spaceId: string,
  uid: string,
  defaultTz: string,
  currentYear: number,
): Promise<string> {
  const id = randomUUID();
  let title = raw.title;
  let sinceYear: number | null = null;
  let sinceLabel: 'turns' | 'anniversary' | null = null;
  const birthday = /^(.*?)['’]s birthday$/i.exec(raw.title);
  if (birthday && raw.allDay && raw.recurrence?.freq === 'yearly') {
    title = birthday[1] ?? raw.title;
    sinceLabel = 'turns';
    if (raw.startDate != null) {
      const y = Number(raw.startDate.slice(0, 4));
      if (y < currentYear) sinceYear = y;
    }
  }
  await repo.insertEvent({
    id,
    spaceId,
    projectId: null,
    title,
    notesMd: '',
    allDay: raw.allDay,
    floating: raw.floating,
    busy: true,
    tz: raw.tzid ?? (raw.floating ? 'UTC' : defaultTz),
    startAt: raw.startAt,
    endAt: raw.endAt,
    startLocal: raw.startLocal,
    endLocal: raw.endLocal,
    startDate: raw.startDate,
    endDate: raw.endDate,
    recurrence: raw.recurrence,
    sinceYear,
    sinceLabel,
    remindersMode: 'inherit',
    reminders: [],
    icsUid: uid,
    seriesParentId: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    version: 1,
  });
  return id;
}
