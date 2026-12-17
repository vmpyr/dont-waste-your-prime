// Calendar data layer: fetch window = visible range expanded to whole
// logical weeks ±1 week; hidden-space items filtered client-side. Day models
// are built from the response with axis math from @prime/core/time.
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useUi as useUiStore } from '../../state/ui.ts';
import {
  getCalendar,
  type BoundarySettings,
  type CalendarResponse,
  type EventInstanceDTO,
  type Granularity,
  type LocalDate,
  type NightRender,
  type PaletteColor,
  type Priority,
  type SpaceDTO,
  type TaskDTO,
  type TaskStatus,
  type TimeZone,
  type UserSettings,
  type Weekday,
} from '@prime/contracts';
import type { IconName } from '../../ui/index.ts';
import {
  addDays,
  axisOrigin,
  boundaryFor,
  collapsedAxisEnd,
  conflictRanges,
  dayEndInstant,
  dayStartInstant,
  formatLocalTime,
  isNight,
  nightIntervals,
  packColumn,
  wallMinutesFrom,
} from '@prime/core';
import { api } from '../../api/client.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import { useSettings, useSpaces } from '../../hooks/useQueries.ts';

/** Settings subset the calendar renders from. */
export interface CalendarContext {
  tz: TimeZone;
  hour12: boolean;
  weekStart: Weekday;
  boundaries: BoundarySettings;
  granularityMin: Granularity;
  nightRender: NightRender;
  monthShowRoutines: boolean;
  breakOverlay: boolean;
  hourPx: number;
}

/** Merge settings into a render context (server defaults when not loaded). */
export function calendarContext(settings: UserSettings | undefined, hourPx = 48): CalendarContext {
  const s = settings;
  return {
    tz: s?.timezone ?? 'UTC',
    hour12: s?.hour12 ?? s?.resolvedLocale.hour12 ?? false,
    weekStart: s?.weekStart ?? s?.resolvedLocale.weekStart ?? 1,
    boundaries: s?.dayBoundaries ?? defaultBoundaries(),
    granularityMin: s?.granularityMin ?? 15,
    nightRender: s?.nightRender ?? 'collapsed',
    monthShowRoutines: s?.monthShowRoutines ?? true,
    breakOverlay: s?.breakOverlay ?? false,
    hourPx,
  };
}

function defaultBoundaries(): BoundarySettings {
  return {
    perWeekday: false,
    default: { start: '08:00', end: '00:00' },
    days: {
      1: { start: '08:00', end: '00:00' },
      2: { start: '08:00', end: '00:00' },
      3: { start: '08:00', end: '00:00' },
      4: { start: '08:00', end: '00:00' },
      5: { start: '08:00', end: '00:00' },
      6: { start: '08:00', end: '00:00' },
      7: { start: '08:00', end: '00:00' },
    },
  };
}

/** `from` of the whole logical week containing `date`. */
export function weekStartDate(date: LocalDate, weekStart: Weekday): LocalDate {
  const d = Temporal.PlainDate.from(date);
  const delta = (d.dayOfWeek - weekStart + 7) % 7;
  return d.subtract({ days: delta }).toString();
}

/** Fetch window: whole logical weeks around the visible range, ±1 week. */
export function fetchWindow(
  visibleFrom: LocalDate,
  visibleTo: LocalDate,
  weekStart: Weekday,
): { from: LocalDate; to: LocalDate } {
  const ws = weekStartDate(visibleFrom, weekStart);
  const we = weekStartDate(visibleTo, weekStart);
  return { from: addDays(ws, -7), to: addDays(we, 13) };
}

/** Query `['calendar', from, to]` for the fetch window. */
export function useCalendarRange(from: LocalDate, to: LocalDate) {
  return useQuery({
    queryKey: queryKeys.calendar(from, to),
    queryFn: () => api(getCalendar, { query: { from, to } }).then((r) => r.data),
  });
}

/** True when a space/project is visible (not hidden, not archived). */
function isVisible(space: SpaceDTO, projectId: string | null): boolean {
  if (!space.visible || space.archivedAt != null) return false;
  if (projectId == null) return true;
  const project = space.projects.find((p) => p.id === projectId);
  return project ? project.visible && project.archivedAt == null : true;
}

/** Color + project color + names for an item's space. */
export function colorsFor(
  spaces: SpaceDTO[] | undefined,
  spaceId: string,
  projectId: string | null,
): {
  color: PaletteColor;
  projectColor: PaletteColor | null;
  spaceName: string;
  projectName: string | null;
} {
  const space = spaces?.find((s) => s.id === spaceId);
  const color = space?.color ?? 'graphite';
  const project = space?.projects.find((p) => p.id === projectId);
  return {
    color,
    projectColor: project?.color ?? null,
    spaceName: space?.name ?? '',
    projectName: project?.name ?? null,
  };
}

/** Normalized calendar item (task or event occurrence) for rendering. */
export interface GridItem {
  id: string;
  type: 'task' | 'event';
  title: string;
  startAt: number;
  endAt: number;
  color: PaletteColor;
  projectColor: PaletteColor | null;
  spaceName: string;
  projectName?: string | null;
  busy: boolean;
  status?: TaskStatus;
  missed?: boolean;
  nightPlaced?: boolean;
  routineId?: string | null;
  occurrenceKey?: string | null;
  hasNotes?: boolean;
  timerRunning?: boolean;
  recurring?: boolean;
  sinceLabel?: string | null;
  eventId?: string;
  actual?: { start: number; end: number } | null;
  priority?: Priority;
}

export function gridItemFromTask(task: TaskDTO, spaces: SpaceDTO[] | undefined): GridItem {
  const { color, projectColor, spaceName, projectName } = colorsFor(
    spaces,
    task.spaceId,
    task.projectId,
  );
  return {
    id: task.id,
    type: 'task',
    title: task.title,
    startAt: task.startAt ?? 0,
    endAt: task.endAt ?? 0,
    color,
    projectColor,
    spaceName,
    projectName,
    busy: true,
    status: task.status,
    missed: task.missed,
    nightPlaced: task.nightPlaced,
    routineId: task.routineId,
    occurrenceKey: task.occurrenceDate,
    hasNotes: task.hasNotes,
    timerRunning: task.timerRunning,
    actual:
      task.completion?.startedAt != null && task.completion.finishedAt != null
        ? { start: task.completion.startedAt, end: task.completion.finishedAt }
        : null,
    priority: task.priority,
  };
}

export function gridItemFromEvent(
  event: EventInstanceDTO,
  spaces: SpaceDTO[] | undefined,
): GridItem {
  const { color, projectColor, spaceName, projectName } = colorsFor(
    spaces,
    event.spaceId,
    event.projectId,
  );
  return {
    id: event.key,
    type: 'event',
    title: event.sinceLabel ?? event.title,
    startAt: event.startAt,
    endAt: event.endAt,
    color,
    projectColor,
    spaceName,
    projectName,
    busy: event.busy,
    recurring: event.recurring,
    sinceLabel: event.sinceLabel,
    eventId: event.eventId,
    // Recurring instances carry `eventId@occurrence` keys; keep that so
    // drags/menus can address a single occurrence (scope=this).
    occurrenceKey: event.recurring ? event.key : null,
  };
}

/** Filter the calendar response to visible spaces. */
export function visibleResponse(
  data: CalendarResponse | undefined,
  spaces: SpaceDTO[] | undefined,
): CalendarResponse {
  const base: CalendarResponse = { tasks: [], eventInstances: [], blocks: [], timeEntries: [] };
  if (!data) return base;
  const taskOk = (t: TaskDTO) => {
    const space = spaces?.find((s) => s.id === t.spaceId);
    return space ? isVisible(space, t.projectId) : true;
  };
  const eventOk = (e: EventInstanceDTO) => {
    const space = spaces?.find((s) => s.id === e.spaceId);
    return space ? isVisible(space, e.projectId) : true;
  };
  return {
    tasks: data.tasks.filter(taskOk),
    eventInstances: data.eventInstances.filter(eventOk),
    blocks: data.blocks,
    timeEntries: data.timeEntries,
  };
}

/** One block laid out in a day column (lane + axis position). */
export interface DayBlock {
  item: GridItem;
  from: number;
  to: number;
  startH: number;
  durH: number;
  lane: number;
  lanes: number;
  hidden: boolean;
  hiddenCount: number;
  night: boolean;
  conflict: boolean;
}

export interface AllDayItem {
  id: string;
  title: string;
  icon?: IconName;
  color: PaletteColor;
  projectColor: PaletteColor | null;
  done: boolean;
  event: boolean;
}

export interface DayModel {
  date: LocalDate;
  dayStart: number;
  nextStart: number;
  /** Axis start/end as decimal hours since midnight (e.g. 7 and 24). */
  axisStartH: number;
  axisEndH: number;
  blocks: DayBlock[];
  hiddenCount: number;
  nightSpans: Array<{ startH: number; durH: number; boundaryLabel?: string }>;
  nightItemCount: number;
  /** Representative night item (color/title) for the strip dot. */
  nightDot: { color: PaletteColor; title: string } | null;
  allDay: AllDayItem[];
  deadlines: Array<{ id: string; title: string; color: PaletteColor }>;
  rails: Array<{ startH: number; durH: number }>;
  bands: Array<{ startH: number; durH: number; quality: 'break' | 'blocked'; label?: string }>;
  isToday: boolean;
}

/** Build per-day render models for the visible dates. */
export function buildDayModels(
  dates: LocalDate[],
  data: CalendarResponse,
  spaces: SpaceDTO[] | undefined,
  opts: BuildOptions,
): DayModel[] {
  const { ctx, nightExpanded } = opts;
  const { tz, boundaries: s, weekStart } = ctx;
  void weekStart;
  const axisStartH = hourOf(axisOrigin(dates, s));
  const collapsedSpanH = collapsedAxisEnd(dates, s, tz) / 60;
  const axisEndH = nightExpanded ? axisStartH + 24 : axisStartH + collapsedSpanH;

  const all = [
    ...data.tasks.map((t) => gridItemFromTask(t, spaces)),
    // All-day instances carry resolved instants too, but only render in the all-day lane.
    ...data.eventInstances.filter((e) => !e.allDay).map((e) => gridItemFromEvent(e, spaces)),
  ];
  const timed = all.filter((i) => i.startAt > 0 && i.endAt > i.startAt);

  const today = Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString();

  return dates.map((date) => {
    const dayStart = dayStartInstant(date, s, tz);
    const nextStart = dayStartInstant(addDays(date, 1), s, tz);
    const nightStart = dayEndInstant(date, s, tz);
    const axisFrom = dayStart;
    // Axis end: wall-clock `axisEndH` on this date (24 = next midnight).
    const axisTo = dayStart + (axisEndH - axisStartH) * 3_600_000;

    // Night spans inside the axis (hatch).
    const rawNights = nightIntervals(axisFrom, axisTo, s, tz);
    const nightSpans = rawNights.map((n, idx) => ({
      startH: hoursSinceMidnight(date, n.from, tz),
      durH:
        (wallMinutesFrom(date, '00:00', n.to, tz) - wallMinutesFrom(date, '00:00', n.from, tz)) /
        60,
      boundaryLabel:
        idx === rawNights.length - 1
          ? formatLocalTime(boundaryFor(addDays(date, 1), s).start)
          : undefined,
    }));

    // Clip timed items to the axis.
    const clipped = timed
      .map((item) => {
        const from = Math.max(item.startAt, axisFrom);
        const to = Math.min(item.endAt, axisTo);
        if (from >= to) return null;
        const night = isNight(from, s, tz) || isNight(Math.max(to - 1, from), s, tz);
        return { item, from, to, night };
      })
      .filter((x): x is NonNullable<typeof x> => x != null);

    const dayItems = nightExpanded ? clipped : clipped.filter((c) => !c.night);

    const packed = packColumn(
      dayItems.map((c) => ({
        id: c.item.id,
        from: c.from,
        to: c.to,
        busy: c.item.busy,
        done: c.item.status === 'done' || c.item.status === 'skipped',
      })),
      3,
    );
    const laneById = new Map(packed.items.map((p) => [p.id, p]));

    const blocks: DayBlock[] = dayItems.map((c) => {
      const p = laneById.get(c.item.id);
      return {
        item: c.item,
        from: c.from,
        to: c.to,
        startH: hoursSinceMidnight(date, c.from, tz),
        durH:
          (wallMinutesFrom(date, '00:00', c.to, tz) - wallMinutesFrom(date, '00:00', c.from, tz)) /
          60,
        lane: p?.lane ?? 0,
        lanes: p?.lanes ?? 1,
        hidden: p?.hidden ?? false,
        hiddenCount: p?.hiddenCount ?? 0,
        night: c.night,
        conflict: dayItems.some(
          (o) => o.item.id !== c.item.id && o.item.busy && c.from < o.to && c.to > o.from,
        ),
      };
    });

    // Conflict rails over the overlap ranges.
    const rails = conflictRanges(
      dayItems.map((c) => ({
        id: c.item.id,
        from: c.from,
        to: c.to,
        busy: c.item.busy,
        done: c.item.status === 'done',
      })),
    ).map((r) => ({
      startH: hoursSinceMidnight(date, r.from, tz),
      durH:
        (wallMinutesFrom(date, '00:00', r.to, tz) - wallMinutesFrom(date, '00:00', r.from, tz)) /
        60,
    }));

    // All-day events for this calendar date.
    const allDay: AllDayItem[] = data.eventInstances
      // Map all-day events by their calendar date (startDate), never by the
      // instant: a midnight start falls inside the previous day's column.
      .filter((e) => e.allDay && allDayDate(e) === date)
      .map((e) => {
        const { color, projectColor } = colorsFor(spaces, e.spaceId, e.projectId);
        return {
          id: e.key,
          title: e.sinceLabel ?? e.title,
          icon: e.sinceLabel ? ('cake' as IconName) : undefined,
          color,
          projectColor,
          done: false,
          event: true,
        };
      });

    // Deadline markers for unscheduled tasks whose deadline falls on this date.
    const deadlines: Array<{ id: string; title: string; color: PaletteColor }> = data.tasks
      .filter(
        (t) =>
          t.deadlineAt != null &&
          t.deadlineAt >= dayStart &&
          t.deadlineAt < nextStart &&
          t.startAt == null &&
          t.status !== 'done' &&
          t.status !== 'skipped',
      )
      .map((t) => ({
        id: t.id,
        title: t.title,
        color: colorsFor(spaces, t.spaceId, t.projectId).color,
      }));

    // Learned-break overlay bands (learned kind only).
    const bands = data.blocks
      .filter((b) => b.kind === 'learned' && b.startAt >= axisFrom && b.startAt < axisTo)
      .map((b) => ({
        startH: hoursSinceMidnight(date, Math.max(b.startAt, axisFrom), tz),
        durH:
          (wallMinutesFrom(date, '00:00', Math.min(b.endAt, axisTo), tz) -
            wallMinutesFrom(date, '00:00', Math.max(b.startAt, axisFrom), tz)) /
          60,
        quality: 'break' as const,
        label:
          b.confidence != null ? `${b.name} · learned ${Math.round(b.confidence * 100)}%` : b.name,
      }));

    // Night dots: items intersecting the night zone [nightStart, nextStart)
    // plus night-placed tasks in this column ( — collapsed night).
    const nightIds = new Set<string>();
    let nightDot: { color: PaletteColor; title: string } | null = null;
    for (const item of all) {
      if (item.startAt <= 0 || item.endAt <= item.startAt) continue;
      const inColumn = item.startAt >= dayStart && item.startAt < nextStart;
      const inNightZone = item.startAt < nextStart && item.endAt > nightStart;
      const isNightItem = (item.nightPlaced && inColumn) || inNightZone;
      if (!isNightItem) continue;
      nightIds.add(item.id);
      if (!nightDot) nightDot = { color: item.color, title: item.title };
    }

    return {
      date,
      dayStart,
      nextStart,
      axisStartH,
      axisEndH,
      blocks,
      hiddenCount: packed.hiddenCount,
      nightSpans,
      nightItemCount: nightIds.size,
      nightDot,
      allDay,
      deadlines,
      rails,
      bands,
      isToday: date === today,
    };
  });
}

interface BuildOptions {
  ctx: CalendarContext;
  nightExpanded: boolean;
}

/** Decimal hours of a wall-clock LocalTime. */
function hourOf(t: string): number {
  const [hh, mm] = t.split(':').map(Number) as [number, number];
  return hh + mm / 60;
}

/** Decimal hours since midnight of `date` at instant `t` (wall clock). */
function hoursSinceMidnight(date: LocalDate, t: number, tz: TimeZone): number {
  return wallMinutesFrom(date, '00:00', t, tz) / 60;
}

/** The calendar date an all-day event belongs to. */
function allDayDate(e: EventInstanceDTO): LocalDate | null {
  if (e.startDate) return e.startDate;
  return Temporal.Instant.fromEpochMilliseconds(e.startAt)
    .toZonedDateTimeISO('UTC')
    .toPlainDate()
    .toString() as LocalDate;
}

/** Minutes-of-day (0..1440) → 'HH:MM'. */
export function minutesToTime(min: number): string {
  const m = Math.round(min) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Shared view hook: fetch window → visible-space filter → day models.
 */
export function useCalendarDays(dates: LocalDate[], hourPx = 48): CalendarDaysResult {
  const { data: settings } = useSettings();
  const ctx = useMemo(() => calendarContext(settings, hourPx), [settings, hourPx]);
  const nightExpanded = useUiStore((s) => s.nightExpanded);
  const range = useMemo(
    () =>
      dates.length > 0
        ? fetchWindow(dates[0] as LocalDate, dates[dates.length - 1] as LocalDate, ctx.weekStart)
        : null,
    [dates, ctx.weekStart],
  );
  const fallback: LocalDate = '2026-01-01';
  const query = useCalendarRange(range?.from ?? fallback, range?.to ?? fallback);
  const { data: spaces } = useSpaces();
  const visible = useMemo(() => visibleResponse(query.data, spaces), [query.data, spaces]);
  const days = useMemo(
    () => (dates.length > 0 ? buildDayModels(dates, visible, spaces, { ctx, nightExpanded }) : []),
    [dates, visible, spaces, ctx, nightExpanded],
  );
  return { days, ctx, nightExpanded, query, spaces };
}

export interface CalendarDaysResult {
  days: DayModel[];
  ctx: CalendarContext;
  nightExpanded: boolean;
  query: ReturnType<typeof useCalendarRange>;
  spaces: SpaceDTO[] | undefined;
}

/** Running-timer elapsed minutes per task (from the calendar time entries). */
export function elapsedByTaskMap(
  timeEntries: CalendarResponse['timeEntries'],
  now: number,
): Map<string, number> {
  const map = new Map<string, number>();
  for (const te of timeEntries) {
    if (te.endAt == null) map.set(te.taskId, Math.max(0, Math.round((now - te.startAt) / 60000)));
  }
  return map;
}

/** Resolved week-start from settings (defaults to Monday). */
export function useResolvedWeekStart(): Weekday {
  const { data: settings } = useSettings();
  return settings?.weekStart ?? settings?.resolvedLocale.weekStart ?? 1;
}
