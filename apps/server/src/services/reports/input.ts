import type {
  BoundarySettings,
  EpochMs,
  LocalDate,
  SkipReason,
  TimeZone,
  WeeklyReportData,
} from '@prime/contracts';
import type {
  ComputeWeeklyReportInput,
  CountedTaskLike,
  ReportProjectInput,
  ReportSpaceInput,
} from '@prime/core/reports';
import { addDays, dayEndInstant, dayStartInstant } from '@prime/core';
import type { RoutineDomain } from '../../repos/routines.ts';
import { reportQueries } from '../../repos/reportQueries.ts';
import type { ServiceCtx } from '../context.ts';

export interface WeekBounds {
  weekStart: LocalDate;
  from: EpochMs;
  to: EpochMs;
}

/** Monday-to-Sunday week bounds in the user's timezone (logical-day based). */
export function weekBounds(
  weekStart: LocalDate,
  boundaries: BoundarySettings,
  tz: TimeZone,
): WeekBounds {
  return {
    weekStart,
    from: dayStartInstant(weekStart, boundaries, tz),
    to: dayStartInstant(addDays(weekStart, 7), boundaries, tz),
  };
}

/**
 * Last calendar date of a flexible period key ('D:…' | 'W:…' | 'M:YYYY-MM').
 * null for malformed keys — such occurrences are skipped from the counted set.
 */
export function periodEndDate(periodKey: string): LocalDate | null {
  const kind = periodKey.slice(0, 2);
  const rest = periodKey.slice(2);
  try {
    if (kind === 'D:') return Temporal.PlainDate.from(rest).toString();
    if (kind === 'W:') return Temporal.PlainDate.from(rest).add({ days: 6 }).toString();
    if (kind === 'M:') {
      const y = Number(rest.slice(0, 4));
      const m = Number(rest.slice(5, 7));
      const first = Temporal.PlainDate.from({ year: y, month: m, day: 1 });
      return first.add({ months: 1 }).add({ days: -1 }).toString();
    }
  } catch {
    return null;
  }
  return null;
}

/** All data the pure report computation needs for one week. */
export interface ReportInputBundle {
  input: ComputeWeeklyReportInput;
  /** Placed routine occurrences (excluded from the counted set). */
  routineOccurrences: Map<string, { status: CountedTaskLike['status']; skipReason: CountedTaskLike['reflectionReason']; at: EpochMs }[]>;
}

function toCountedTask(t: {
  id: string;
  spaceId: string;
  projectId: string | null;
  title: string;
  status: CountedTaskLike['status'];
  startAt: EpochMs | null;
  endAt: EpochMs | null;
  deadlineAt: EpochMs | null;
  estimateMin: number;
  routineId: string | null;
  reflectionReason: CountedTaskLike['reflectionReason'];
  finishedAt: EpochMs | null;
  actualDurationMin: number | null;
  templateValues: Record<string, unknown>;
  periodEndAt?: EpochMs | null;
}): CountedTaskLike {
  return {
    id: t.id,
    spaceId: t.spaceId,
    projectId: t.projectId,
    title: t.title,
    status: t.status,
    startAt: t.startAt,
    endAt: t.endAt,
    deadlineAt: t.deadlineAt,
    estimateMin: t.estimateMin,
    routineId: t.routineId,
    reflectionReason: t.reflectionReason,
    finishedAt: t.finishedAt,
    actualDurationMin: t.actualDurationMin,
    missedAt: null,
    templateValues: t.templateValues,
    ...(t.periodEndAt != null ? { periodEndAt: t.periodEndAt } : {}),
  };
}

/** Assemble the computeWeeklyReport input for a user's week. */
export async function loadReportInput(
  ctx: ServiceCtx,
  bounds: WeekBounds,
  now: EpochMs,
): Promise<ReportInputBundle> {
  const settings = await ctx.repos.settings.get();
  const tz = settings.timezone;
  const boundaries = settings.dayBoundaries;
  const partial = now < bounds.to;

  const [spaceRows, tasks, routines, timeEntries, activity, previous] = await Promise.all([
    ctx.repos.spaces.listWithProjects(),
    ctx.repos.tasks.list(),
    ctx.repos.routines.list(),
    reportQueries(ctx).listTimeEntriesInRange(bounds.from, bounds.to),
    reportQueries(ctx).listRescheduledActivity(bounds.from, bounds.to),
    ctx.repos.weeklyReports.findByWeek(addDays(bounds.weekStart, -7)),
  ]);

  const spaces: ReportSpaceInput[] = spaceRows.map(({ space }) => ({
    id: space.id,
    name: space.name,
    color: space.color,
    kind: space.kind,
    weeklyTargetMin: space.weeklyTargetMin,
  }));
  const projects: ReportProjectInput[] = spaceRows.flatMap(({ space, projects: ps }) =>
    ps.map((p) => ({
      id: p.id,
      spaceId: space.id,
      name: p.name,
      color: p.color,
      weeklyTargetMin: p.weeklyTargetMin,
    })),
  );

  const routineOccurrences = new Map<string, { status: CountedTaskLike['status']; skipReason: SkipReason | null; at: EpochMs }[]>();
  const countedTasks: CountedTaskLike[] = [];
  for (const t of tasks) {
    const status = t.status;
    const reflectionReason = (t.reflectionReason ?? null) as CountedTaskLike['reflectionReason'];
    if (t.routineId != null && t.startAt != null) {
      // Placed occurrence: feeds adherence/streaks and is also a task in the
      // counted set — the core decides membership by startAt within the week.
      const list = routineOccurrences.get(t.routineId) ?? [];
      list.push({ status, skipReason: reflectionReason as SkipReason | null, at: t.startAt });
      routineOccurrences.set(t.routineId, list);
      countedTasks.push(toCountedTask({ ...t, status, reflectionReason }));
      continue;
    }
    if (t.routineId != null && t.periodKey != null) {
      // Unplaced flexible leftover — counted via its period end.
      const endDate = periodEndDate(t.periodKey);
      if (endDate == null) continue;
      countedTasks.push(
        toCountedTask({
          ...t,
          status,
          reflectionReason,
          periodEndAt: dayEndInstant(endDate, boundaries, tz),
        }),
      );
      continue;
    }
    countedTasks.push(toCountedTask({ ...t, status, reflectionReason }));
  }

  const routineInputs = routines.map((r: RoutineDomain) => ({
    id: r.id,
    title: r.title,
    mode: r.mode,
    noteTemplate: r.noteTemplate,
    // Streaks/adherence are "as of" the week end: later occurrences belong
    // to the future and must not affect this week's numbers.
    occurrences: (routineOccurrences.get(r.id) ?? [])
      .filter((o) => o.at < bounds.to)
      .sort((a, b) => a.at - b.at),
  }));

  const input: ComputeWeeklyReportInput = {
    from: bounds.from,
    to: bounds.to,
    now,
    partial,
    weekStartDate: bounds.weekStart,
    tz,
    settings: { dayBoundaries: boundaries },
    tasks: countedTasks,
    routines: routineInputs,
    spaces,
    projects,
    timeEntries: timeEntries.map((e) => ({ taskId: e.taskId, startAt: e.startAt, endAt: e.endAt })),
    activity: activity.map((a) => ({ at: a.at })),
    previous: previous ? (previous.data as WeeklyReportData) : null,
  };

  return { input, routineOccurrences };
}
