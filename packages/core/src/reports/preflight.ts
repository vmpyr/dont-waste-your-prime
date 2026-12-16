import type { TaskStatus } from '@prime/contracts';
import { countedSet, plannedMin, type CountedSetInput, type CountedTaskLike } from './compute.ts';

export type PreflightItem = {
  id: string;
  title: string;
  spaceId: string;
  projectId: string | null;
  plannedMin: number;
  status: TaskStatus;
  routineId: string | null;
};

/**
 * Pre-flight — counted tasks still needing a status (not done/skipped),
 * including unplaced flexible leftovers and deadline-in-week unscheduled tasks.
 */
export function preflightItems(input: CountedSetInput, tasks: CountedTaskLike[]): PreflightItem[] {
  const { counted } = countedSet(input, tasks);
  return counted
    .filter((c) => c.status === 'scheduled' || c.status === 'in_progress' || c.status === 'unscheduled')
    .map((c) => ({
      id: c.id,
      title: c.title,
      spaceId: c.spaceId,
      projectId: c.projectId,
      plannedMin: plannedMin(c),
      status: c.status,
      routineId: c.routineId,
    }));
}