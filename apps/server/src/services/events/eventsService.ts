import {
  ApiError,
  type EventDTO,
  type EventDraft,
  type EventInstanceDTO,
  type EventOverridePatch,
  type LocalDate,
  type Scope,
  type Weekday,
} from '@prime/contracts';
import { addDays } from '@prime/core';
import { repos } from '../../repos/index.ts';
import type { EventDomain, EventOverrideDomain, EventPatch } from '../../repos/events.ts';
import type { ServiceCtx } from '../context.ts';
import { itemHooks } from '../hooks/index.ts';
import { eventRef, lww, type Mut } from '../mut.ts';
import { assertOwnedRefs, channelsFromReminders } from '../ownership.ts';
import { eventInstances, type InstanceInput } from './instances.ts';

export interface EventCreateInput extends EventDraft {
  id: string;
}

export async function createEvent(ctx: ServiceCtx, input: EventCreateInput, baseVersion: number | undefined): Promise<Mut<EventDTO>> {
  await assertOwnedRefs(ctx, {
    spaceId: input.spaceId,
    projectId: input.projectId ?? null,
    channels: channelsFromReminders(input.reminders),
  });
  const settings = await ctx.repos.settings.get();
  const allDay = input.allDay ?? false;
  const floating = input.floating ?? false;
  const tz = input.tz ?? (allDay || floating ? 'UTC' : settings.timezone);
  const normalized = normalizeTimes(input, allDay, floating);
  const space = await ctx.repos.spaces.find(input.spaceId);
  const sinceLabel = input.sinceLabel ?? (input.sinceYear != null ? (space?.icon === 'cake' ? 'turns' : 'anniversary') : null);

  const created = await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    return r.events.insert({
      id: input.id,
      spaceId: input.spaceId,
      projectId: input.projectId ?? null,
      title: input.title,
      notesMd: input.notesMd ?? '',
      allDay,
      floating,
      busy: input.busy ?? (allDay ? false : true),
      tz,
      startAt: normalized.startAt,
      endAt: normalized.endAt,
      startLocal: normalized.startLocal,
      endLocal: normalized.endLocal,
      startDate: normalized.startDate,
      endDate: normalized.endDate,
      recurrence: input.recurrence ?? null,
      sinceYear: input.sinceYear ?? null,
      sinceLabel,
      remindersMode: input.remindersMode ?? 'inherit',
      reminders: input.reminders ?? [],
    });
  });
  const dto = await eventToDtoFor(ctx, created);
  await itemHooks.onItemChanged(ctx, { ref: eventRef(created.id), oldIntervals: [], newIntervals: [] });
  return lww(baseVersion, 0, dto);
}

export async function listEvents(ctx: ServiceCtx): Promise<EventDTO[]> {
  const events = await ctx.repos.events.list();
  const out: EventDTO[] = [];
  for (const ev of events) {
    out.push(await eventToDtoFor(ctx, ev));
  }
  return out;
}

export async function getEvent(ctx: ServiceCtx, id: string): Promise<EventDTO> {
  const ev = await loadEventOr404(ctx, id);
  return eventToDtoFor(ctx, ev);
}

export async function patchEvent(
  ctx: ServiceCtx,
  id: string,
  patch: EventPatch,
  scope: Scope | undefined,
  occurrence: LocalDate | undefined,
  baseVersion: number | undefined,
): Promise<Mut<EventDTO>> {
  const ev = await loadEventOr404(ctx, id);
  await assertOwnedRefs(
    ctx,
    {
      spaceId: patch.spaceId ?? null,
      projectId: patch.projectId ?? null,
      channels: channelsFromReminders(patch.reminders),
    },
    ev.spaceId,
  );
  if (ev.recurrence != null && scope === 'this' && occurrence != null) {
    await patchOverride(ctx, ev, occurrence, patch);
    await itemHooks.onItemChanged(ctx, { ref: eventRef(id), oldIntervals: [], newIntervals: [] });
    const updated = (await ctx.repos.events.find(id)) ?? ev;
    return lww(baseVersion, ev.version, await eventToDtoFor(ctx, updated));
  }
  if (ev.recurrence != null && scope === 'following') {
    if (occurrence == null) throw new ApiError('validation', 'scope=following requires an occurrence date');
    const child = await splitSeries(ctx, ev, occurrence, patch);
    await itemHooks.onItemChanged(ctx, { ref: eventRef(id), oldIntervals: [], newIntervals: [] });
    await itemHooks.onItemChanged(ctx, { ref: eventRef(child.id), oldIntervals: [], newIntervals: [] });
    return lww(baseVersion, ev.version, await eventToDtoFor(ctx, child));
  }
  // 'all' or plain update.
  const basePatch = eventPatchFromBody(patch);
  validateMergedTimes(ev, basePatch);
  const updated = (await ctx.repos.events.update(id, basePatch)) ?? ev;
  await itemHooks.onItemChanged(ctx, { ref: eventRef(id), oldIntervals: [], newIntervals: [] });
  return lww(baseVersion, ev.version, await eventToDtoFor(ctx, updated));
}

export async function deleteEvent(
  ctx: ServiceCtx,
  id: string,
  scope: Scope | undefined,
  occurrence: LocalDate | undefined,
): Promise<{ ok: true }> {
  const ev = await loadEventOr404(ctx, id);
  if (ev.recurrence == null || scope === 'all' || (scope == null && occurrence == null)) {
    const children = await ctx.repos.events.listBySeriesParent(id);
    await ctx.db.transaction().execute(async (trx) => {
      const r = repos({ db: trx, userId: ctx.userId });
      await r.events.softDelete(id);
      for (const child of children) await r.events.softDelete(child.id);
    });
    await itemHooks.onItemChanged(ctx, { ref: eventRef(id), oldIntervals: [], newIntervals: [] });
    return { ok: true };
  }
  if (scope === 'this' && occurrence != null) {
    await ctx.repos.events.overrides().upsert({ eventId: id, occurrenceKey: occurrence, cancelled: true });
    await itemHooks.onItemChanged(ctx, { ref: eventRef(id), oldIntervals: [], newIntervals: [] });
    return { ok: true };
  }
  if (scope === 'following' && occurrence != null) {
    const child = await splitSeries(ctx, ev, occurrence, {});
    const grandchildren = await ctx.repos.events.listBySeriesParent(child.id);
    await ctx.db.transaction().execute(async (trx) => {
      const r = repos({ db: trx, userId: ctx.userId });
      await r.events.softDelete(child.id);
      for (const g of grandchildren) await r.events.softDelete(g.id);
    });
    await itemHooks.onItemChanged(ctx, { ref: eventRef(id), oldIntervals: [], newIntervals: [] });
    return { ok: true };
  }
  throw new ApiError('validation', 'scope=this/following requires an occurrence date');
}

/** Undo a series delete: revive the soft-deleted event and its split children. */
export async function restoreEvent(
  ctx: ServiceCtx,
  id: string,
  baseVersion: number | undefined,
): Promise<Mut<EventDTO>> {
  const ev = await ctx.repos.events.findAny(id);
  if (!ev || ev.deletedAt == null) throw new ApiError('not_found', 'Event not found');
  await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    for (const child of await r.events.listAnyBySeriesParent(id)) {
      await r.events.restore(child.id);
    }
    await r.events.restore(id);
  });
  const updated = (await ctx.repos.events.find(id)) ?? ev;
  const dto = await eventToDtoFor(ctx, updated);
  await itemHooks.onItemChanged(ctx, { ref: eventRef(id), oldIntervals: [], newIntervals: [] });
  return lww(baseVersion, ev.version, dto);
}

/** Build instances for a range (calendar/upcoming). */
export async function eventInstancesForRange(
  ctx: ServiceCtx,
  from: LocalDate,
  to: LocalDate,
  tz: string,
  weekStart: Weekday,
): Promise<EventInstanceDTO[]> {
  const events = await ctx.repos.events.list();
  const overrides = new Map<string, EventOverrideDomain[]>();
  for (const ev of events) {
    overrides.set(ev.id, await ctx.repos.events.overrides().listForEvent(ev.id));
  }
  const input: InstanceInput = { events, overrides, from, to, tz, weekStart };
  return eventInstances(input);
}

// ---- internals ----

async function patchOverride(ctx: ServiceCtx, ev: EventDomain, occurrence: LocalDate, patch: EventPatch): Promise<void> {
  const allowed: (keyof EventOverridePatch)[] = ['title', 'notesMd', 'startAt', 'endAt', 'startLocal', 'endLocal', 'startDate', 'endDate', 'busy'];
  const ov: EventOverridePatch = {};
  for (const key of allowed) {
    const v = (patch as Record<string, unknown>)[key];
    if (v !== undefined) (ov as Record<string, unknown>)[key] = v;
  }
  const forbidden = ['recurrence', 'allDay', 'floating', 'tz', 'sinceYear', 'sinceLabel', 'remindersMode', 'reminders', 'spaceId', 'projectId'].filter(
    (k) => (patch as Record<string, unknown>)[k] !== undefined,
  );
  if (forbidden.length > 0) {
    throw new ApiError('validation', 'These fields cannot change on a single occurrence', { fields: forbidden });
  }
  if (ov.startAt != null && ov.endAt != null && ov.endAt <= ov.startAt) {
    throw new ApiError('validation', 'endAt must be after startAt');
  }
  if (ov.startLocal != null && ov.endLocal != null && ov.endLocal <= ov.startLocal) {
    throw new ApiError('validation', 'endLocal must be after startLocal');
  }
  if (ov.startDate != null && ov.endDate != null && ov.endDate < ov.startDate) {
    throw new ApiError('validation', 'endDate must not be before startDate');
  }
  await ctx.repos.events.overrides().upsert({ eventId: ev.id, occurrenceKey: occurrence, patch: ov });
}

/** Split: original truncated before `occurrence`, new series starts there. */
async function splitSeries(ctx: ServiceCtx, ev: EventDomain, occurrence: LocalDate, patch: EventPatch): Promise<EventDomain> {
  if (ev.recurrence == null) throw new ApiError('validation', 'Cannot split a non-recurring event');
  const rule = ev.recurrence;
  const prevDate = addDays(occurrence, -1);
  const truncatedEnds =
    rule.ends.type === 'on' && rule.ends.date < prevDate
      ? rule.ends
      : { type: 'on' as const, date: prevDate };
  const childRule = { ...rule, startsOn: occurrence, ends: rule.ends };
  const patch2 = eventPatchFromBody(patch);

  let child: EventDomain | null = null;
  await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    await r.events.update(ev.id, { recurrence: { ...rule, ends: truncatedEnds } });
    child = await r.events.insert({
      spaceId: ev.spaceId,
      projectId: ev.projectId,
      title: ev.title,
      notesMd: ev.notesMd,
      allDay: ev.allDay,
      floating: ev.floating,
      busy: ev.busy,
      tz: ev.tz,
      startAt: ev.startAt,
      endAt: ev.endAt,
      startLocal: ev.startLocal,
      endLocal: ev.endLocal,
      startDate: ev.startDate,
      endDate: ev.endDate,
      recurrence: childRule,
      sinceYear: ev.sinceYear,
      sinceLabel: ev.sinceLabel,
      remindersMode: ev.remindersMode,
      reminders: ev.reminders,
      icsUid: ev.icsUid,
      seriesParentId: ev.seriesParentId ?? ev.id,
    });
    if (Object.keys(patch2).length > 0) {
      child = (await r.events.update(child.id, patch2)) ?? child;
    }
    const moved = await r.events.overrides().listForEventFrom(ev.id, occurrence);
    for (const ov of moved) {
      await r.events.overrides().upsert({ eventId: child.id, occurrenceKey: ov.occurrenceKey, cancelled: ov.cancelled, patch: ov.patch });
      await r.events.overrides().delete(ev.id, ov.occurrenceKey);
    }
  });
  if (!child) throw new ApiError('internal', 'Event split failed');
  return child;
}

function eventPatchFromBody(patch: EventPatch): EventPatch {
  const out: EventPatch = {};
  for (const key of [
    'spaceId',
    'projectId',
    'title',
    'notesMd',
    'allDay',
    'floating',
    'busy',
    'tz',
    'startAt',
    'endAt',
    'startLocal',
    'endLocal',
    'startDate',
    'endDate',
    'recurrence',
    'sinceYear',
    'sinceLabel',
    'remindersMode',
    'reminders',
  ] as const) {
    const v = (patch as Record<string, unknown>)[key];
    if (v !== undefined) (out as Record<string, unknown>)[key] = v;
  }
  return out;
}

/** Normalize stored time columns by event kind (all-day / floating / timed). */
function normalizeTimes(
  input: { allDay?: boolean; floating?: boolean; startAt?: number | null; endAt?: number | null; startLocal?: string | null; endLocal?: string | null; startDate?: string | null; endDate?: string | null },
  allDay: boolean,
  floating: boolean,
): {
  startAt: number | null;
  endAt: number | null;
  startLocal: string | null;
  endLocal: string | null;
  startDate: string | null;
  endDate: string | null;
} {
  if (allDay) {
    const startDate = input.startDate ?? null;
    if (startDate == null) throw new ApiError('validation', 'All-day events require startDate');
    const endDate = input.endDate ?? startDate;
    if (endDate != null && startDate != null && endDate < startDate) {
      throw new ApiError('validation', 'endDate must not be before startDate');
    }
    return {
      startAt: null,
      endAt: null,
      startLocal: null,
      endLocal: null,
      startDate,
      endDate,
    };
  }
  if (floating) {
    if (input.startLocal == null || input.endLocal == null) {
      throw new ApiError('validation', 'Floating timed events require startLocal and endLocal');
    }
    if (input.endLocal <= input.startLocal) {
      throw new ApiError('validation', 'endLocal must be after startLocal');
    }
    return { startAt: null, endAt: null, startLocal: input.startLocal, endLocal: input.endLocal, startDate: null, endDate: null };
  }
  if (input.startAt == null || input.endAt == null) {
    throw new ApiError('validation', 'Timed events require startAt and endAt');
  }
  if (input.endAt <= input.startAt) {
    throw new ApiError('validation', 'endAt must be after startAt');
  }
  return { startAt: input.startAt, endAt: input.endAt, startLocal: null, endLocal: null, startDate: null, endDate: null };
}

/** Validate merged (existing + patch) time ranges for plain/'all' updates. */
function validateMergedTimes(ev: EventDomain, patch: EventPatch): void {
  const merged = {
    allDay: patch.allDay ?? ev.allDay,
    floating: patch.floating ?? ev.floating,
    startAt: patch.startAt !== undefined ? patch.startAt : ev.startAt,
    endAt: patch.endAt !== undefined ? patch.endAt : ev.endAt,
    startLocal: patch.startLocal !== undefined ? patch.startLocal : ev.startLocal,
    endLocal: patch.endLocal !== undefined ? patch.endLocal : ev.endLocal,
    startDate: patch.startDate !== undefined ? patch.startDate : ev.startDate,
    endDate: patch.endDate !== undefined ? patch.endDate : ev.endDate,
  };
  if (merged.endAt != null && merged.startAt != null && merged.endAt <= merged.startAt) {
    throw new ApiError('validation', 'endAt must be after startAt');
  }
  if (merged.endLocal != null && merged.startLocal != null && merged.endLocal <= merged.startLocal) {
    throw new ApiError('validation', 'endLocal must be after startLocal');
  }
  if (merged.endDate != null && merged.startDate != null && merged.endDate < merged.startDate) {
    throw new ApiError('validation', 'endDate must not be before startDate');
  }
}

async function eventToDtoFor(ctx: ServiceCtx, ev: EventDomain): Promise<EventDTO> {
  const overrides = await ctx.repos.events.overrides().listForEvent(ev.id);
  return eventToDto(ev, overrides);
}

export function eventToDto(ev: EventDomain, overrides: EventOverrideDomain[]): EventDTO {
  return {
    id: ev.id,
    spaceId: ev.spaceId,
    projectId: ev.projectId,
    title: ev.title,
    notesMd: ev.notesMd,
    allDay: ev.allDay,
    floating: ev.floating,
    busy: ev.busy,
    tz: ev.tz,
    startAt: ev.startAt,
    endAt: ev.endAt,
    startLocal: ev.startLocal,
    endLocal: ev.endLocal,
    startDate: ev.startDate,
    endDate: ev.endDate,
    recurrence: ev.recurrence,
    sinceYear: ev.sinceYear,
    sinceLabel: ev.sinceLabel,
    remindersMode: ev.remindersMode,
    reminders: ev.reminders,
    icsUid: ev.icsUid,
    seriesParentId: ev.seriesParentId,
    overrides: overrides.map((o) => ({ occurrenceKey: o.occurrenceKey, cancelled: o.cancelled, patch: o.patch })),
    createdAt: ev.createdAt,
    updatedAt: ev.updatedAt,
    version: ev.version,
  };
}

async function loadEventOr404(ctx: ServiceCtx, id: string): Promise<EventDomain> {
  const ev = await ctx.repos.events.find(id);
  if (!ev) throw new ApiError('not_found', 'Event not found');
  return ev;
}
