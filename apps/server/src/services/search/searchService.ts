import type { SearchResult } from '@prime/contracts';
import type { ServiceCtx } from '../context.ts';
import { eventToDto } from '../events/eventsService.ts';
import { routineToDto } from '../routines/routinesService.ts';
import { taskToDto } from '../tasks/mapping.ts';
import type { TimeEntryDomain } from '../../repos/activity.ts';

const MAX = 20;

/** Palette search: title LIKE across tasks/events/routines, max 20 total. */
export async function searchItems(ctx: ServiceCtx, q: string): Promise<SearchResult> {
  const [tasks, events, routines] = await Promise.all([
    ctx.repos.tasks.searchByTitle(q, MAX),
    ctx.repos.events.searchByTitle(q, MAX),
    ctx.repos.routines.searchByTitle(q, MAX),
  ]);

  const running = await ctx.repos.timeEntries.runningTimer();
  const runningTimers = new Map<string, TimeEntryDomain>();
  if (running) runningTimers.set(running.taskId, running);
  const settings = await ctx.repos.settings.get();
  const dtoCtx = { now: ctx.clock.now(), settings, runningTimers };

  const taskDtos = tasks.map((t) => taskToDto(t, dtoCtx));
  let remaining = MAX - taskDtos.length;

  const eventDtos: SearchResult['events'] = [];
  for (const ev of events) {
    if (remaining <= 0) break;
    const overrides = await ctx.repos.events.overrides().listForEvent(ev.id);
    eventDtos.push(eventToDto(ev, overrides));
    remaining--;
  }

  const routineDtos = routines.slice(0, Math.max(0, remaining)).map(routineToDto);

  return { tasks: taskDtos, events: eventDtos, routines: routineDtos };
}
