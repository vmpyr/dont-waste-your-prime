import type { RoutineStats, SkipReason, TaskStatus } from '@prime/contracts';
import { addDays, adherence, bestStreak, currentStreak, logicalDayOf, periodKeyFor, weekOf } from '@prime/core';
import type { RoutineDomain } from '../../repos/routines.ts';
import type { ServiceCtx } from '../context.ts';

interface CountedOccurrence {
  date: string;
  status: TaskStatus;
  skipReason: SkipReason | null;
}

/** Adherence/streaks over the counted occurrences of a routine. */
export async function routineStats(ctx: ServiceCtx, routine: RoutineDomain): Promise<RoutineStats> {
  const [tasks, settings] = await Promise.all([ctx.repos.tasks.listByRoutine(routine.id), ctx.repos.settings.get()]);
  const now = ctx.clock.now();
  const tz = settings.timezone;
  const boundaries = settings.dayBoundaries;
  const weekStart = settings.resolvedLocale.weekStart;
  const today = logicalDayOf(now, boundaries, tz);

  const occs: CountedOccurrence[] = [];
  for (const t of tasks) {
    let counted: boolean;
    if (t.occurrenceDate != null) {
      counted = t.startAt != null && t.startAt < now;
    } else if (t.periodKey != null) {
      const period = t.periodKey.startsWith('W:') ? 'week' : t.periodKey.startsWith('M:') ? 'month' : 'day';
      counted = t.periodKey < periodKeyFor(today, period, weekStart);
    } else {
      counted = false;
    }
    if (!counted) continue;
    occs.push({
      date: t.occurrenceDate ?? t.periodKey ?? '',
      status: t.status,
      skipReason: t.reflectionReason as SkipReason | null,
    });
  }
  occs.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const week = weekOf(now, boundaries, tz, weekStart);
  const inWeek = occs.filter((o) => o.date >= week.weekStartDate && o.date < addDays(week.weekStartDate, 7));
  const inMonth = occs.filter((o) => o.date.slice(0, 7) === today.slice(0, 7));

  const series12w: (number | null)[] = [];
  for (let i = 11; i >= 0; i--) {
    const ws = addDays(week.weekStartDate, -7 * i);
    const slice = occs.filter((o) => o.date >= ws && o.date < addDays(ws, 7));
    series12w.push(adherence(slice));
  }

  return {
    adherence: {
      week: adherence(inWeek),
      month: adherence(inMonth),
      all: adherence(occs),
    },
    currentStreak: currentStreak(occs),
    bestStreak: bestStreak(occs),
    series12w,
  };
}
