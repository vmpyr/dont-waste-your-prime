// Single source of TanStack Query keys.
// The first element of each key is a QueryKeyRoot used by SSE invalidation.
import type { QueryKeyRoot } from '@prime/contracts';
import type { LocalDate } from '@prime/contracts';

export const queryKeys = {
  calendar: (from: LocalDate, to: LocalDate) => ['calendar', from, to] as const,
  tasksUnscheduled: () => ['tasks', 'unscheduled'] as const,
  tasksOverdue: () => ['tasks', 'overdue'] as const,
  upcoming: (days: number) => ['upcoming', days] as const,
  task: (id: string) => ['task', id] as const,
  event: (id: string) => ['event', id] as const,
  routine: (id: string) => ['routine', id] as const,
  routines: () => ['routines'] as const,
  spaces: () => ['spaces'] as const,
  settings: () => ['settings'] as const,
  targets: (week: LocalDate) => ['targets', week] as const,
  timer: () => ['timer'] as const,
  notifications: () => ['notifications'] as const,
  reports: () => ['reports'] as const,
  report: (week: LocalDate) => ['report', week] as const,
  blocks: () => ['blocks'] as const,
  channels: () => ['channels'] as const,
  tokens: () => ['tokens'] as const,
  admin: (...rest: unknown[]) => ['admin', ...rest] as const,
};

/** The QueryKeyRoot for any key produced by queryKeys. */
export function keyRoot(key: readonly unknown[]): QueryKeyRoot {
  return key[0] as QueryKeyRoot;
}

/** True when a query key's root is in the persisted whitelist. */
export const PERSISTED_ROOTS: readonly QueryKeyRoot[] = [
  'calendar',
  'tasks',
  'upcoming',
  'spaces',
  'settings',
  'routines',
  'timer',
  'task',
  'event',
  'routine',
];