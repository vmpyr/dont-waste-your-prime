// Fixture-mode resolvers: serve sample data keyed by
// endpoint path so UI work doesn't block on the server.
import type { EndpointDefinition, EndpointInput } from '@prime/contracts';
import {
  calendarFor,
  instance,
  me,
  notifications,
  routines,
  settings,
  spaces,
  tasks,
  timerState,
} from './data';

type Handler = (input: Record<string, unknown>) => unknown;

const registry = new Map<string, Handler>();

function register(path: string, handler: Handler): void {
  registry.set(path, handler);
}

// system / auth / settings
register('/instance', () => instance);
register('/auth/me', () => me);
register('/settings', () => settings);

// spaces + targets
register('/spaces', () => spaces);
register('/targets', (input) => ({
  week: input.week,
  spaces: spaces
    .filter((s) => s.kind === 'goal' && s.weeklyTargetMin != null)
    .map((s) => ({
      spaceId: s.id,
      done: 570,
      planned: 1020,
      target: s.weeklyTargetMin,
      projects: s.projects.map((p) => ({ projectId: p.id, done: 0, planned: 0, target: null })),
    })),
}));

// calendar + tasks + upcoming
register('/calendar', (input) => calendarFor(String(input.from), String(input.to)));
register('/tasks', (input) => {
  const view = input.view;
  if (view === 'overdue') {
    return tasks.filter((t) => t.missed);
  }
  return tasks.filter((t) => t.status === 'unscheduled');
});
register('/tasks/:id', (input) => {
  const task = tasks.find((t) => t.id === input.id);
  return { task, activity: [], timeEntries: [] };
});
register('/upcoming', (input) => {
  const days = Number(input.days ?? 7);
  return {
    days: Array.from({ length: days }, (_, i) => {
      const date = Temporal.PlainDate.from('2026-12-16').add({ days: i }).toString();
      const dayTasks = tasks.filter((t) => {
        if (!t.startAt) return false;
        const d = Temporal.Instant.fromEpochMilliseconds(t.startAt)
          .toZonedDateTimeISO('Europe/Berlin')
          .toPlainDate()
          .toString();
        return d === date;
      });
      return { date, tasks: dayTasks, events: [], reminders: [] };
    }),
  };
});

// timer / notifications / routines / reports
register('/timer', () => timerState);
register('/notifications', () => ({ items: notifications, nextCursor: null }));
register('/routines', () => routines);
register('/reports', () => [
  {
    weekStart: '2026-12-07',
    completionTime: 0.78,
    completionCount: 0.71,
    plannedMin: 1320,
    actualMin: 1180,
    stale: true,
    partial: false,
    generatedAt: 1733760000000,
  },
  {
    weekStart: '2026-11-30',
    completionTime: 0.64,
    completionCount: 0.6,
    plannedMin: 1200,
    actualMin: 800,
    stale: false,
    partial: false,
    generatedAt: 1733155200000,
  },
]);
register('/blocks', () => []);

/** Resolve a fixture for an endpoint; null when unhandled. */
export function fixtureFor(
  endpoint: EndpointDefinition,
  input: Record<string, unknown>,
): unknown {
  const handler = registry.get(endpoint.path);
  if (handler) return handler(input);
  return undefined;
}

/** Whether an endpoint has a registered fixture. */
export function hasFixture(endpoint: EndpointDefinition): boolean {
  return registry.has(endpoint.path);
}

export type { EndpointInput };