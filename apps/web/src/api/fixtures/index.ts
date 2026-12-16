// Fixture-mode resolvers: serve sample data keyed by endpoint path so UI work
// doesn't need the server.
import type { EndpointDefinition } from '@prime/contracts';
import { ApiError } from '@prime/contracts';
import type { InstanceDTO, MeResponse, UserSettings } from '@prime/contracts';
import {
  adminInstance,
  adminUsers,
  calendarFor,
  instance,
  invites,
  me,
  notifications,
  reportList,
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

// Fixture-mode state overrides for auth/setup visual checks: `?fixture=setup`
// (unconfigured instance), `?fixture=anon` (signed out), `?fixture=onboarding`
// (fresh user), `?fixture=admin` (admin session). Default keeps the standard
// session so existing fixture screens keep working.
function fixtureFlag(): string | null {
  try {
    return new URLSearchParams(window.location.search).get('fixture');
  } catch {
    return null;
  }
}

function fixtureInstance(): InstanceDTO {
  const flag = fixtureFlag();
  const next = { ...instance };
  if (flag === 'setup') next.setupDone = false;
  return next;
}

function fixtureMe(): MeResponse | null {
  const flag = fixtureFlag();
  if (flag === 'anon' || flag === 'setup') return null;
  if (flag === 'onboarding') {
    return { ...me, settings: { ...settings, onboardingDone: false } as UserSettings };
  }
  if (flag === 'admin') {
    return { ...me, user: { ...me.user, role: 'admin' as const } };
  }
  return me;
}

// system / auth / settings
register('/instance', () => fixtureInstance());
register('/auth/me', () => {
  const f = fixtureMe();
  // null (anon/setup fixtures) must surface as an ApiError so fetchMe returns
  // null instead of the client's default-empty `{}` (fixtureCall ?? fallback).
  if (f === null) throw new ApiError('unauthenticated', 'no session');
  return f;
});
register('/auth/logout', () => ({ ok: true }));
register('/auth/login', () => me);
register('/auth/register', () => me);
register('/setup', () => me);
register('/auth/invite/:token', (input) => {
  // GET (params only) = inviteInfo, POST (body) = acceptInvite.
  if (input.body) return fixtureMe();
  return { valid: true, inviterName: 'Sam Ortiz', instanceName: instance.name };
});
register('/auth/reset/:token', () => ({ valid: true }));
register('/settings', () => settings);
register('/settings/ics-all-token/rotate', () => ({ icsToken: 'all-ics-token' }));

// spaces + targets
register('/spaces', (input) => {
  if (input.archived === 1) return spaces.filter((s) => s.archivedAt != null);
  return spaces.filter((s) => s.archivedAt == null);
});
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
register('/reports', () => reportList);
register('/blocks', () => []);

// settings/admin feature fixtures
register('/channels', () => []);
register('/tokens', () => []);
register('/admin/users', () => adminUsers);
register('/admin/invites', () => invites);
register('/admin/instance', () => adminInstance);

/** Resolve a fixture for an endpoint; undefined when unhandled. */
export function fixtureFor(
  endpoint: EndpointDefinition,
  input: Record<string, unknown>,
): unknown {
  const handler = registry.get(endpoint.path);
  if (!handler) return undefined;
  // Handlers read their params/query/body fields flat, so merge the
  // transport-shaped input ({query,params,body}) before dispatch.
  const raw = input as { body?: Record<string, unknown>; params?: Record<string, unknown>; query?: Record<string, unknown> };
  const merged = { ...raw.query, ...raw.params, ...raw.body };
  return handler(merged);
}

/** Whether an endpoint has a registered fixture. */
export function hasFixture(endpoint: EndpointDefinition): boolean {
  return registry.has(endpoint.path);
}