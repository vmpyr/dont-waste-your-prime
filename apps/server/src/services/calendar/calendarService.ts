import type { BlockInstanceDTO, CalendarResponse, LocalDate, UpcomingDayDTO, UpcomingResponse, Weekday } from '@prime/contracts';
import { addDays, dayStartInstant, expandBlocks, logicalDayOf, toLocal } from '@prime/core';
import type { TimeEntryDomain } from '../../repos/activity.ts';
import type { EventOverrideDomain } from '../../repos/events.ts';
import type { TaskDomain } from '../../repos/tasks.ts';
import type { ServiceCtx } from '../context.ts';
import { eventInstances } from '../events/instances.ts';
import { ensureMaterializedThrough } from '../routines/materialize.ts';
import { taskToDto } from '../tasks/mapping.ts';
import { timeEntryToDto } from '../tasks/tasksService.ts';

/** Calendar range with synchronous materialization through `to`. */
export async function getCalendar(ctx: ServiceCtx, from: LocalDate, to: LocalDate): Promise<CalendarResponse> {
  const settings = await ctx.repos.settings.get();
  const tz = settings.timezone;
  const boundaries = settings.dayBoundaries;
  const fromT = dayStartInstant(from, boundaries, tz);
  const toT = dayStartInstant(addDays(to, 1), boundaries, tz);

  await ensureMaterializedThrough(ctx, to);

  const [scheduled, deadlineTasks, events, blocks, timeEntries] = await Promise.all([
    ctx.repos.tasks.listByStartRange({ from: fromT, to: toT }),
    ctx.repos.tasks.listByDeadlineRange({ from: fromT, to: toT }),
    ctx.repos.events.list(),
    ctx.repos.blocks.list(),
    ctx.repos.timeEntries.listByRange(fromT, toT),
  ]);
  // A task with a start AND a deadline in range can match both queries —
  // de-duplicate by id so it renders once.
  const tasksById = new Map<string, TaskDomain>();
  for (const t of scheduled) tasksById.set(t.id, t);
  for (const t of deadlineTasks) {
    if (t.routineId == null && t.status === 'unscheduled' && !tasksById.has(t.id)) tasksById.set(t.id, t);
  }
  const tasks = [...tasksById.values()];

  const running = await ctx.repos.timeEntries.runningTimer();
  const runningTimers = new Map<string, TimeEntryDomain>();
  if (running) runningTimers.set(running.taskId, running);
  const dtoCtx = { now: ctx.clock.now(), settings, runningTimers };

  const overrides = new Map<string, EventOverrideDomain[]>();
  for (const ev of events) overrides.set(ev.id, await ctx.repos.events.overrides().listForEvent(ev.id));
  const eventInstancesOut = eventInstances({ events, overrides, from, to, tz, weekStart: settings.resolvedLocale.weekStart });

  const blockInstances: BlockInstanceDTO[] = [];
  for (const b of blocks) {
    if (b.suppressed) continue;
    const expanded = expandBlocks([{ weekdays: b.weekdays, start: b.start, end: b.end }], fromT, toT, tz);
    for (const e of expanded) {
      blockInstances.push({
        blockId: b.id,
        kind: b.kind,
        name: b.name,
        startAt: e.interval.from,
        endAt: e.interval.to,
        confidence: b.confidence,
      });
    }
  }

  return {
    tasks: tasks.map((t) => taskToDto(t, dtoCtx)),
    eventInstances: eventInstancesOut,
    blocks: blockInstances,
    timeEntries: timeEntries.map(timeEntryToDto),
  };
}

/** Next N logical days: tasks, event instances, pending reminders. */
export async function getUpcoming(ctx: ServiceCtx, days: number): Promise<UpcomingResponse> {
  const settings = await ctx.repos.settings.get();
  const tz = settings.timezone;
  const boundaries = settings.dayBoundaries;
  const weekStart: Weekday = settings.resolvedLocale.weekStart;
  const now = ctx.clock.now();
  const today = logicalDayOf(now, boundaries, tz);
  const dates: LocalDate[] = [];
  for (let i = 0; i < days; i++) dates.push(addDays(today, i));
  const fromT = dayStartInstant(today, boundaries, tz);
  const toT = dayStartInstant(addDays(today, days), boundaries, tz);
  const lastDate = dates[dates.length - 1] ?? today;

  const [tasks, reminders, events] = await Promise.all([
    ctx.repos.tasks.listByStartRange({ from: fromT, to: toT }),
    ctx.repos.reminderInstances.listByFireRange(fromT, toT),
    ctx.repos.events.list(),
  ]);
  const overrides = new Map<string, EventOverrideDomain[]>();
  for (const ev of events) overrides.set(ev.id, await ctx.repos.events.overrides().listForEvent(ev.id));
  const instances = eventInstances({ events, overrides, from: today, to: lastDate, tz, weekStart });

  const taskIds = [...new Set(reminders.filter((r) => r.itemKind === 'task').map((r) => r.itemId))];
  const eventIds = [...new Set(reminders.filter((r) => r.itemKind === 'event').map((r) => r.itemId))];
  const taskTitles = new Map((await ctx.repos.tasks.listByIds(taskIds)).map((t) => [t.id, t.title]));
  const eventTitles = new Map((await ctx.repos.events.listByIds(eventIds)).map((e) => [e.id, e.title]));

  const running = await ctx.repos.timeEntries.runningTimer();
  const runningTimers = new Map<string, TimeEntryDomain>();
  if (running) runningTimers.set(running.taskId, running);
  const dtoCtx = { now, settings, runningTimers };

  const daysOut: UpcomingDayDTO[] = dates.map((date) => ({
    date,
    tasks: tasks
      .filter((t) => t.startAt != null && toLocal(t.startAt, tz).date === date)
      .map((t) => taskToDto(t, dtoCtx)),
    events: instances.filter((i) => (i.startDate ?? (i.startAt != null ? toLocal(i.startAt, tz).date : null)) === date),
    reminders: reminders
      .filter((r) => toLocal(r.fireAt, tz).date === date)
      .map((r) => ({
        id: r.id,
        itemKind: r.itemKind,
        itemId: r.itemId,
        occurrenceKey: r.occurrenceKey,
        fireAt: r.fireAt,
        status: r.status,
        snoozed: r.snoozed,
        title: r.itemKind === 'task' ? (taskTitles.get(r.itemId) ?? '') : (eventTitles.get(r.itemId) ?? ''),
      })),
  }));
  return { days: daysOut };
}
