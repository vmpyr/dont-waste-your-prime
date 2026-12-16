import type { Interval, LocalDate, ReportListItem, TaskDTO, WeeklyReportDTO } from '@prime/contracts';
import { ApiError } from '@prime/contracts';
import { computeWeeklyReport, preflightItems, renderReportMarkdown } from '@prime/core/reports';
import { transition, type TaskLike } from '@prime/core';
import { repos } from '../../repos/index.ts';
import type { WeeklyReportDomain } from '../../repos/reports.ts';
import type { ServiceCtx } from '../context.ts';
import { loadReportInput, weekBounds } from './input.ts';
import { markReportsStale } from './stale.ts';
import { taskToDto } from './taskDto.ts';

function reportToDto(r: WeeklyReportDomain): WeeklyReportDTO {
  return {
    id: r.id,
    weekStart: r.weekStart,
    fromAt: r.fromAt,
    toAt: r.toAt,
    partial: r.partial,
    generatedAt: r.generatedAt,
    stale: r.stale,
    data: r.data,
  };
}

/** "Mon 7 Dec – Sun 13 Dec 2026" label for the markdown header. */
export function weekLabel(weekStart: LocalDate): string {
  const start = Temporal.PlainDate.from(weekStart);
  const end = start.add({ days: 6 });
  const dayName = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const monthName = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${dayName[start.dayOfWeek - 1]} ${start.day} ${monthName[start.month - 1]} – ${
    dayName[end.dayOfWeek - 1]
  } ${end.day} ${monthName[end.month - 1]} ${end.year}`;
}

/** `GET /reports` — full list (sparkline series is the last 12 rows client-side). */
export async function listReports(ctx: ServiceCtx): Promise<ReportListItem[]> {
  const rows = await ctx.repos.weeklyReports.list();
  return rows.map((r) => ({
    weekStart: r.weekStart,
    completionTime: r.data.headline.completionTime,
    completionCount: r.data.headline.completionCount,
    plannedMin: r.data.headline.plannedMin,
    actualMin: r.data.headline.actualMin,
    stale: r.stale,
    partial: r.partial,
    generatedAt: r.generatedAt,
  }));
}

export async function getReport(ctx: ServiceCtx, weekStart: LocalDate): Promise<WeeklyReportDTO> {
  const row = await ctx.repos.weeklyReports.findByWeek(weekStart);
  if (!row) throw new ApiError('not_found', 'No report for this week');
  return reportToDto(row);
}

/** `POST /reports/:weekStart/generate` — compute, upsert (overwrite), stale=0. */
export async function generateReport(ctx: ServiceCtx, weekStart: LocalDate): Promise<WeeklyReportDTO> {
  const settings = await ctx.repos.settings.get();
  const bounds = weekBounds(weekStart, settings.dayBoundaries, settings.timezone);
  const now = ctx.clock.now();
  const { input } = await loadReportInput(ctx, bounds, now);
  const data = computeWeeklyReport(input);
  const row = await ctx.repos.weeklyReports.upsert({
    weekStart,
    fromAt: bounds.from,
    toAt: bounds.to,
    partial: now < bounds.to,
    generatedAt: now,
    stale: false,
    data,
  });
  return reportToDto(row);
}

/** `GET /reports/:weekStart/preflight` — counted leftovers as full TaskDTOs. */
export async function preflightReport(ctx: ServiceCtx, weekStart: LocalDate): Promise<TaskDTO[]> {
  const settings = await ctx.repos.settings.get();
  const bounds = weekBounds(weekStart, settings.dayBoundaries, settings.timezone);
  const now = ctx.clock.now();
  const { input } = await loadReportInput(ctx, bounds, now);
  const items = preflightItems(
    { from: bounds.from, to: bounds.to, now, partial: now < bounds.to },
    input.tasks,
  );
  const allTasks = await ctx.repos.tasks.list();
  const byId = new Map(allTasks.map((t) => [t.id, t]));
  const dtoCtx = {
    now,
    tz: settings.timezone,
    boundaries: settings.dayBoundaries,
    missedGraceMin: settings.missedGraceMin,
    autoSkipAfterMin: settings.autoSkipAfterMin,
  };
  return items
    .map((item) => byId.get(item.id))
    .filter((t): t is NonNullable<typeof t> => t != null)
    .map((t) => taskToDto(t, dtoCtx));
}

/** `POST /reports/:weekStart/skip-remaining` — skip all leftovers with no_reason. */
export async function skipRemainingReport(ctx: ServiceCtx, weekStart: LocalDate): Promise<void> {
  const settings = await ctx.repos.settings.get();
  const bounds = weekBounds(weekStart, settings.dayBoundaries, settings.timezone);
  const now = ctx.clock.now();
  const { input } = await loadReportInput(ctx, bounds, now);
  const items = preflightItems(
    { from: bounds.from, to: bounds.to, now, partial: now < bounds.to },
    input.tasks,
  );
  const allTasks = await ctx.repos.tasks.list();
  const byId = new Map(allTasks.map((t) => [t.id, t]));

  const intervals: Interval[] = [];
  await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    for (const item of items) {
      const task = byId.get(item.id);
      if (!task) continue;
      // TaskDomain.reflectionReason is a loose string; the domain union is safe here.
      const result = transition(task as unknown as TaskLike, { type: 'skip', reason: 'no_reason' }, { now });
      if (!result.ok) continue;
      await r.tasks.update(task.id, result.patch);
      await r.taskActivity.append({
        taskId: task.id,
        at: now,
        kind: 'skipped',
        data: { reason: 'no_reason' },
      });
      if (task.startAt != null && task.endAt != null) {
        intervals.push({ from: task.startAt, to: task.endAt });
      } else if (task.deadlineAt != null) {
        intervals.push({ from: task.deadlineAt, to: task.deadlineAt + 60000 });
      }
    }
    if (intervals.length > 0) {
      await markReportsStale({ ...ctx, db: trx, repos: r }, intervals);
    }
  });
}

/** `GET /reports/:weekStart/export?format=md` — stored report as markdown. */
export async function exportReportMarkdown(ctx: ServiceCtx, weekStart: LocalDate): Promise<string> {
  const row = await ctx.repos.weeklyReports.findByWeek(weekStart);
  if (!row) throw new ApiError('not_found', 'No report for this week');
  return renderReportMarkdown(row.data, { weekLabel: weekLabel(weekStart) });
}
