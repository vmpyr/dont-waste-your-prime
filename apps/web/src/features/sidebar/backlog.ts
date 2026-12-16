// Pure helpers for the Unscheduled tab: current-week flexible-occurrence
// grouping, backlog sorting and hidden-space filtering (tested in backlog.test.ts).
import { isMissed } from '@prime/core';
import type { LocalDate, RoutineDTO, SpaceDTO, TaskDTO } from '@prime/contracts';

export type BacklogSort = 'priority' | 'deadline' | 'space' | 'duration' | 'created';

export const BACKLOG_SORTS: readonly BacklogSort[] = [
  'priority',
  'deadline',
  'space',
  'duration',
  'created',
];

/** Monday-relative week start date (weekStart: 1=Mon … 7=Sun). */
export function weekStartOf(date: LocalDate, weekStart: number): LocalDate {
  const d = Temporal.PlainDate.from(date);
  const delta = (d.dayOfWeek - weekStart + 7) % 7;
  return d.subtract({ days: delta }).toString() as LocalDate;
}

/** Flexible-occurrence period key for a week (`W:<weekStartDate>`). */
export function weekPeriodKey(weekStartDate: LocalDate): string {
  return `W:${weekStartDate}`;
}

/** A space contributes rows only while visible and not archived. */
export function spaceVisible(space: SpaceDTO | undefined): boolean {
  return space != null && space.visible && space.archivedAt == null;
}

/** True when a space (and its project, when set) is visible. Unknown spaces
 * (spaces not loaded yet) stay visible — only known hidden/archived filter out. */
export function inVisibleSpace(
  spaceId: string,
  projectId: string | null,
  spaces: SpaceDTO[] | undefined,
): boolean {
  const space = spaces?.find((s) => s.id === spaceId);
  if (spaces == null || space == null) return true;
  if (!space.visible || space.archivedAt != null) return false;
  if (projectId == null) return true;
  const project = space.projects.find((p) => p.id === projectId);
  return project ? project.visible && project.archivedAt == null : true;
}

/** True when a task's space is visible (not hidden/archived). */
export function taskSpaceVisible(task: TaskDTO, spaces: SpaceDTO[] | undefined): boolean {
  return inVisibleSpace(task.spaceId, task.projectId, spaces);
}

/** Deadline-passed unscheduled tasks belong to Overdue — exclude from the backlog. */
export function isBacklogCandidate(task: TaskDTO, now: number, missedGraceMin: number): boolean {
  return !isMissed(task, now, { missedGraceMin });
}

/** Weekly occurrence count of a routine's active flexible segment, or null. */
export function flexibleCount(routine: RoutineDTO | undefined, periodStart: LocalDate): number | null {
  if (!routine) return null;
  const active = routine.schedule
    .filter((s) => s.mode === 'flexible' && s.effectiveFrom <= periodStart)
    .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1))[0];
  return active?.mode === 'flexible' ? active.rule.count : null;
}

export interface RoutineGroup {
  routineId: string;
  title: string;
  spaceId: string;
  projectId: string | null;
  /** Remaining unscheduled occurrences in the current period. */
  remaining: number;
  /** Weekly occurrence count from the routine rule, when resolvable. */
  total: number | null;
  tasks: TaskDTO[];
}

/** Split the unscheduled list into flexible-occurrence groups + plain backlog. */
export function groupUnscheduled(
  tasks: TaskDTO[],
  spaces: SpaceDTO[] | undefined,
  routines: RoutineDTO[] | undefined,
  weekStart: LocalDate,
): { routines: RoutineGroup[]; backlog: TaskDTO[] } {
  const periodKey = weekPeriodKey(weekStart);
  const flexible = tasks.filter((t) => t.routineId != null && t.periodKey === periodKey);
  const backlog = tasks.filter((t) => t.routineId == null);

  const byRoutine = new Map<string, TaskDTO[]>();
  for (const t of flexible) {
    const routineId = t.routineId;
    if (routineId == null) continue;
    const list = byRoutine.get(routineId);
    if (list) list.push(t);
    else byRoutine.set(routineId, [t]);
  }

  const routinesOut: RoutineGroup[] = [...byRoutine.entries()].map(([routineId, list]) => {
    const first = list[0] as TaskDTO;
    const routine = routines?.find((r) => r.id === routineId);
    return {
      routineId,
      title: routine?.title ?? first.title,
      spaceId: first.spaceId,
      projectId: first.projectId,
      remaining: list.length,
      total: flexibleCount(routine, weekStart),
      tasks: list,
    };
  });

  void spaces; // grouping itself is space-agnostic; visibility filtering is separate
  return { routines: routinesOut, backlog };
}

/**
 * Sort a backlog copy. Semantics: priority P1→P4, deadline soonest first
 * (none last), space by sidebar order, duration longest first, created newest
 * first (updatedAt proxy — createdAt is not exposed). Ties break by title.
 */
export function sortBacklog(
  tasks: TaskDTO[],
  sort: BacklogSort,
  spaceOrder: Map<string, number>,
): TaskDTO[] {
  const key = (t: TaskDTO): number => {
    switch (sort) {
      case 'priority':
        return t.priority;
      case 'deadline':
        return t.deadlineAt ?? Number.MAX_SAFE_INTEGER;
      case 'space':
        return spaceOrder.get(t.spaceId) ?? Number.MAX_SAFE_INTEGER;
      case 'duration':
        return -t.estimateMin;
      case 'created':
        return -t.updatedAt;
    }
  };
  return [...tasks].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    if (ka !== kb) return ka < kb ? -1 : 1;
    return a.title.localeCompare(b.title);
  });
}
