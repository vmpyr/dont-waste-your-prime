// Fixture-mode scheduling: the shared fixtures don't register the suggest /
// context / plan endpoints, so this module computes them client-side from the
// sample data using the same core functions the server runs.
import type { QueryClient } from '@tanstack/react-query';
import {
  DEFAULT_SETTINGS,
  type CalendarResponse,
  type EpochMs,
  type Interval,
  type LocalDate,
  type PlanProposal,
  type PlanUnfit,
  type SchedulingContext,
  type SchedulingSettings,
  type SoftBlock,
  type SuggestedSlot,
  type TaskDTO,
  type TaskDetailDTO,
  type UnfitReason,
  type UserSettings,
  type Weekday,
} from '@prime/contracts';
import {
  addDays,
  dayStartInstant,
  isNight,
  planDayWeek,
  suggest,
  weekOf,
  type PlanFilters,
  type PlanItem,
  type SuggestInput,
  type SuggestTask,
  type TargetDeficit,
} from '@prime/core';
import { queryClient as sharedQueryClient } from '../../app/queryClient.ts';
import { replaceTaskInCaches } from '../../api/optimistic/helpers.ts';
import { calendarNow } from '../calendar/now.ts';
import {
  blocks as staticBlocks,
  calendarFor as calendarForStatic,
  settings as staticSettings,
  spaces as staticSpaces,
  tasks as staticTasks,
} from '../../api/fixtures/data.ts';

const TZ = 'Europe/Berlin';

/** Current logical week [from, to] for `now`. */
function currentWeek(now: EpochMs, settings: UserSettings, tz: string): Interval {
  const ws = (settings.weekStart ?? settings.resolvedLocale.weekStart ?? 1) as Weekday;
  return weekOf(now, settings.dayBoundaries, tz, ws);
}

/** Suggest lookahead: rest of today + 7 logical days. */
function suggestRange(now: EpochMs, settings: UserSettings, tz: string): Interval {
  const today = Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(tz).toPlainDate().toString() as LocalDate;
  const from = Math.max(now, dayStartInstant(today, settings.dayBoundaries, tz));
  const to = dayStartInstant(addDays(today, 7), settings.dayBoundaries, tz);
  return { from, to };
}

/** Sample productivity: 0.8 in weekday morning/afternoon bins, 0.3 elsewhere. */
function fixtureProductivity(): number[] {
  const bins = new Array<number>(672).fill(0.3);
  for (let wd = 0; wd < 7; wd++) {
    for (let h = 8; h < 11; h++) {
      for (let m = 0; m < 4; m++) bins[wd * 96 + h * 4 + m] = 0.8;
    }
    for (let h = 13; h < 17; h++) {
      for (let m = 0; m < 4; m++) bins[wd * 96 + h * 4 + m] = 0.8;
    }
  }
  return bins;
}

/** Hard = explicit block occurrences; soft = learned breaks. */
function blocksFrom(
  blocks: CalendarResponse['blocks'],
): { hard: Interval[]; soft: SoftBlock[] } {
  const hard: Interval[] = [];
  const soft: SoftBlock[] = [];
  for (const b of blocks) {
    const interval: Interval = { from: b.startAt, to: b.endAt };
    if (b.kind === 'explicit') hard.push(interval);
    else soft.push({ interval, confidence: b.confidence ?? 0.5, name: b.name });
  }
  return { hard, soft };
}

/** Timed busy items: scheduled/in-progress/done tasks + timed busy events. */
function busyFrom(
  tasks: TaskDTO[],
  events: CalendarResponse['eventInstances'],
  excludeTaskId?: string,
): Interval[] {
  const out: Interval[] = [];
  for (const t of tasks) {
    if (t.id === excludeTaskId) continue;
    if (t.startAt != null && t.endAt != null && t.endAt > t.startAt) {
      if (t.status === 'scheduled' || t.status === 'in_progress' || t.status === 'done') {
        out.push({ from: t.startAt, to: t.endAt });
      }
    }
  }
  for (const e of events) {
    if (e.busy && e.endAt > e.startAt) out.push({ from: e.startAt, to: e.endAt });
  }
  return out;
}

/** SuggestTask slice from a TaskDTO. */
function suggestTaskFrom(t: TaskDTO): SuggestTask {
  return {
    id: t.id,
    spaceId: t.spaceId,
    projectId: t.projectId ?? undefined,
    durationMin: t.estimateMin,
    priority: t.priority,
    deadlineAt: t.deadlineAt ?? undefined,
    routineId: t.routineId ?? undefined,
    periodKey: t.periodKey ?? undefined,
  };
}

/** Space-level target deficit for the current logical week. */
function targetDeficitFor(
  spaceId: string,
  tasks: TaskDTO[],
  spaces: typeof staticSpaces,
  now: EpochMs,
  settings: UserSettings,
): TargetDeficit | null {
  const space = spaces.find((s) => s.id === spaceId);
  if (!space?.weeklyTargetMin) return null;
  const week = currentWeek(now, settings, settings.timezone);
  const planned = tasks
    .filter((t) => t.spaceId === spaceId && t.startAt != null && t.startAt >= week.from && t.startAt < week.to)
    .reduce((sum, t) => sum + Math.round(((t.endAt ?? t.startAt ?? 0) - (t.startAt ?? 0)) / 60000), 0);
  const deficit = space.weeklyTargetMin - planned;
  return deficit >= 60 ? { name: space.name, deficitMin: deficit } : null;
}

/** Merge cached + static fixture data (cached wins so fixture mutations stick). */
function fixtureData(): {
  tasks: TaskDTO[];
  events: CalendarResponse['eventInstances'];
  blocks: CalendarResponse['blocks'];
  spaces: typeof staticSpaces;
  settings: UserSettings;
  now: EpochMs;
} {
  const tasks = new Map<string, TaskDTO>();
  for (const [, data] of sharedQueryClient.getQueriesData<CalendarResponse>({ queryKey: ['calendar'] })) {
    for (const t of data?.tasks ?? []) tasks.set(t.id, t);
  }
  for (const [, data] of sharedQueryClient.getQueriesData<TaskDTO[]>({ queryKey: ['tasks'] })) {
    for (const t of data ?? []) tasks.set(t.id, t);
  }
  const taskList = tasks.size > 0 ? [...tasks.values()] : staticTasks;

  let events: CalendarResponse['eventInstances'] = [];
  let blocks: CalendarResponse['blocks'] = staticBlocks;
  for (const [, data] of sharedQueryClient.getQueriesData<CalendarResponse>({ queryKey: ['calendar'] })) {
    if (data?.eventInstances) events = [...events, ...data.eventInstances];
    if (data?.blocks && data.blocks.length > 0) blocks = data.blocks;
  }
  if (events.length === 0) {
    const cal = calendarForStatic('2026-12-14', '2026-12-20');
    events = cal.eventInstances;
    blocks = cal.blocks;
  }

  const settings = sharedQueryClient.getQueryData<UserSettings>(['settings']) ?? ({
    ...DEFAULT_SETTINGS,
    ...staticSettings,
  } as UserSettings);
  const spaces = sharedQueryClient.getQueryData<typeof staticSpaces>(['spaces']) ?? staticSpaces;
  return { tasks: taskList, events, blocks, spaces, settings, now: calendarNow() };
}

/** `GET /scheduling/context` computed from fixture data. */
export function fixtureSchedulingContext(from: EpochMs, to: EpochMs): SchedulingContext {
  const { tasks, events, blocks, settings } = fixtureData();
  const { hard, soft } = blocksFrom(blocks);
  return {
    from,
    to,
    busy: busyFrom(tasks, events),
    hardBlocks: hard,
    softBlocks: soft,
    productivity: fixtureProductivity(),
    rejections: [],
    settings: {
      timezone: settings.timezone,
      dayBoundaries: settings.dayBoundaries,
      granularityMin: settings.granularityMin,
      bufferMin: settings.bufferMin,
      hiddenAsBusy: settings.hiddenAsBusy,
    } as SchedulingSettings,
  };
}

/** `POST /suggest` computed from fixture data. */
export function fixtureSuggest(
  taskId: string,
  allowAfterDeadline?: boolean,
): { slots: SuggestedSlot[]; reasonIfEmpty: UnfitReason | null } {
  const { tasks, events, blocks, spaces, settings, now } = fixtureData();
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return { slots: [], reasonIfEmpty: null };
  const { hard, soft } = blocksFrom(blocks);
  const input: SuggestInput = {
    now,
    tz: settings.timezone,
    settings,
    task: suggestTaskFrom(task),
    range: suggestRange(now, settings, settings.timezone),
    busy: busyFrom(tasks, events, taskId),
    hardBlocks: hard,
    softBlocks: soft,
    exclusions: [],
    productivity: fixtureProductivity(),
    siblingOccurrences: [],
    allowAfterDeadline,
    targetDeficit: targetDeficitFor(task.spaceId, tasks, spaces, now, settings),
  };
  return suggest(input);
}

/** `POST /plan` computed from fixture data. */
export function fixturePlan(
  scope: 'day' | 'week',
  filters?: PlanFilters,
): { proposals: PlanProposal[]; unfit: PlanUnfit[] } {
  const { tasks, events, blocks, spaces, settings, now } = fixtureData();
  const items: PlanItem[] = tasks
    .filter((t) => t.status === 'unscheduled')
    .map((t) => ({
      id: t.id,
      task: suggestTaskFrom(t),
      targetDeficit: targetDeficitFor(t.spaceId, tasks, spaces, now, settings),
      createdAt: t.updatedAt,
    }));
  const { hard, soft } = blocksFrom(blocks);
  return planDayWeek({
    scope,
    now,
    tz: settings.timezone,
    settings,
    items,
    context: {
      busy: busyFrom(tasks, events),
      hardBlocks: hard,
      softBlocks: soft,
      productivity: fixtureProductivity(),
      exclusions: {},
      siblingOccurrences: {},
    },
    filters,
  });
}

/** Optimistically mark a task scheduled (fixture accept/place). */
export function patchTaskPlaced(
  queryClient: QueryClient,
  taskId: string,
  startAt: EpochMs,
  endAt: EpochMs,
): void {
  const task = findTask(queryClient, taskId);
  if (!task) return;
  const settings = sharedQueryClient.getQueryData<UserSettings>(['settings']);
  const nightPlaced = isNight(startAt, settings?.dayBoundaries ?? staticSettings.dayBoundaries, settings?.timezone ?? TZ);
  replaceTaskInCaches(queryClient, {
    ...task,
    status: 'scheduled',
    startAt,
    endAt,
    nightPlaced,
  });
}

/** Optimistically mark a task unscheduled again (fixture undo). */
export function patchTaskUnplaced(queryClient: QueryClient, taskId: string): void {
  const task = findTask(queryClient, taskId);
  if (!task) return;
  replaceTaskInCaches(queryClient, { ...task, status: 'unscheduled', startAt: null, endAt: null, nightPlaced: false });
}

/** Apply accepted placements to the fixture caches. */
export function fixturePlanAccept(
  queryClient: QueryClient,
  placements: Array<{ taskId: string; startAt: EpochMs; endAt: EpochMs }>,
): void {
  for (const p of placements) patchTaskPlaced(queryClient, p.taskId, p.startAt, p.endAt);
}

function findTask(queryClient: QueryClient, id: string): TaskDTO | undefined {
  const detail = queryClient.getQueryData<TaskDetailDTO>(['task', id]);
  if (detail?.task) return detail.task;
  for (const view of ['unscheduled', 'overdue'] as const) {
    const list = queryClient.getQueryData<TaskDTO[]>(['tasks', view]);
    const found = list?.find((t) => t.id === id);
    if (found) return found;
  }
  const calendars = queryClient.getQueriesData<CalendarResponse>({ queryKey: ['calendar'] });
  for (const [, data] of calendars) {
    const found = data?.tasks.find((t) => t.id === id);
    if (found) return found;
  }
  return undefined;
}
