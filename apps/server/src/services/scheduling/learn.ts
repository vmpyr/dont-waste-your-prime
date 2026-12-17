import type { Interval, TimeZone, UserSettings } from '@prime/contracts';
import { addDays, logicalDayOf, startOfLocalDate, toLocal, weekdayOf } from '@prime/core/time';
import { applyRejection, learnBreaks, type LearnedHistory } from '@prime/core/scheduling';
import { clipInterval } from '@prime/core/scheduling';
import { schedulingQueries } from '../../repos/schedulingQueries.ts';
import type { ServiceCtx } from '../context.ts';
import { assertOwned } from '../ownership.ts';
import { eventBusyIntervals } from './context.ts';
import { toBlockDTO } from './dto.ts';

// Learned-break history: used intervals per local date (done actuals ∪
// in-progress actual ∪ busy timed events) over the last learnWeeks same-weekday days.

export async function buildLearnHistory(
  ctx: ServiceCtx,
  now: number,
  tz: TimeZone,
  settings: UserSettings,
): Promise<LearnedHistory> {
  const s = settings.dayBoundaries;
  const Y = settings.learnWeeks;
  const today = logicalDayOf(now, s, tz);
  const dates: string[] = [];
  for (let w = 1; w <= 7; w++) {
    const offset = (weekdayOf(today) - w + 7) % 7;
    for (let i = 0; i < Y; i++) dates.push(addDays(today, -(offset + i * 7)));
  }
  const unique = [...new Set(dates)].sort();
  const from = startOfLocalDate(unique[0] as string, tz);
  const to = startOfLocalDate(addDays(unique[unique.length - 1] as string, 1), tz);
  const usedByDate = new Map<string, Interval[]>();
  for (const d of unique) usedByDate.set(d, []);

  const addUsed = (a: number, b: number): void => {
    const clipped = clipInterval({ from: a, to: b }, from, to);
    if (!clipped) return;
    let cur = toLocal(clipped.from, tz).date;
    const last = toLocal(clipped.to - 1, tz).date;
    while (cur <= last) {
      const dayStart = startOfLocalDate(cur, tz);
      const dayEnd = startOfLocalDate(addDays(cur, 1), tz);
      const c = clipInterval({ from: clipped.from, to: clipped.to }, dayStart, dayEnd);
      if (c) usedByDate.get(cur)?.push(c);
      cur = addDays(cur, 1);
    }
  };

  const q = schedulingQueries(ctx);
  for (const d of await q.doneActuals(from)) addUsed(d.actualStart, d.actualEnd);

  const tasks = await ctx.repos.tasks.list();
  for (const t of tasks) {
    if (t.deletedAt != null || t.status !== 'in_progress') continue;
    const a = t.startAt ?? now;
    const b = t.finishedAt ?? t.endAt ?? now;
    if (b > a) addUsed(a, b);
  }

  const cancelled = await q.cancelledOccurrences();
  const weekStart = settings.resolvedLocale.weekStart ?? 1;
  const events = await ctx.repos.events.list();
  for (const e of events) {
    if (e.deletedAt != null || e.allDay || !e.busy) continue;
    for (const iv of eventBusyIntervals(e, { from, to }, tz, weekStart, cancelled)) addUsed(iv.from, iv.to);
  }

  return unique.map((d) => ({ date: d, used: usedByDate.get(d) ?? [] }));
}

/** Run learned-break learning for the user now (job + recompute endpoint). */
export async function runLearnBreaksForUser(ctx: ServiceCtx): Promise<void> {
  const settings = await ctx.repos.settings.get();
  if (!settings.learnFromHistory) return;
  const tz = settings.timezone;
  const now = ctx.clock.now();
  const history = await buildLearnHistory(ctx, now, tz, settings);
  const all = (await ctx.repos.blocks.list()).filter((b) => b.kind === 'learned').map(toBlockDTO);
  const result = learnBreaks({
    now,
    tz,
    settings,
    history,
    existingLearned: all,
    suppressed: all.filter((b) => b.suppressed),
  });
  for (const u of result.upserts) {
    if (u.id) {
      await ctx.repos.blocks.update(u.id, {
        name: u.name,
        weekdays: u.weekdays,
        start: u.start,
        end: u.end,
        confidence: u.confidence,
        suppressed: false,
      });
    } else {
      await ctx.repos.blocks.insert({
        kind: 'learned',
        name: u.name,
        weekdays: u.weekdays,
        start: u.start,
        end: u.end,
        confidence: u.confidence,
        source: u.source,
        suppressed: false,
      });
    }
  }
  for (const r of result.removals) await ctx.repos.blocks.hardDelete(r.id);
}

/** A "never here" rejection: persist + strengthen a rejection-sourced learned block. */
export async function rejectSuggestionForUser(
  ctx: ServiceCtx,
  input: { taskId: string | null; startAt: number; endAt: number },
): Promise<{ blockId: string }> {
  if (input.taskId != null) await assertOwned(ctx, 'task', input.taskId);
  const settings = await ctx.repos.settings.get();
  const blocks = (await ctx.repos.blocks.list())
    .filter((b) => b.kind === 'learned' && !b.suppressed)
    .map(toBlockDTO);
  const upsert = applyRejection(blocks, { startAt: input.startAt, endAt: input.endAt }, settings.timezone, settings);
  let blockId = upsert.id ?? '';
  if (settings.learnFromRejections) {
    if (upsert.id) {
      const updated = await ctx.repos.blocks.update(upsert.id, {
        name: upsert.name,
        weekdays: upsert.weekdays,
        start: upsert.start,
        end: upsert.end,
        confidence: upsert.confidence,
        suppressed: false,
      });
      blockId = updated?.id ?? upsert.id;
    } else {
      const created = await ctx.repos.blocks.insert({
        kind: 'learned',
        name: upsert.name,
        weekdays: upsert.weekdays,
        start: upsert.start,
        end: upsert.end,
        confidence: upsert.confidence,
        source: 'rejection',
        suppressed: false,
      });
      blockId = created.id;
    }
  }
  await ctx.repos.suggestionRejections.insert({ taskId: input.taskId, startAt: input.startAt, endAt: input.endAt, blockId });
  return { blockId };
}
