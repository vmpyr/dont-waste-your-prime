import type { EndpointDefinition } from '../endpoint.ts';
import * as system from './system.ts';
import * as admin from './admin.ts';
import * as settings from './settings.ts';
import * as spaces from './spaces.ts';
import * as targets from './targets.ts';
import * as calendar from './calendar.ts';
import * as search from './search.ts';
import * as tasks from './tasks.ts';
import * as timer from './timer.ts';
import * as timeEntries from './timeEntries.ts';
import * as events from './events.ts';
import * as routines from './routines.ts';
import * as scheduling from './scheduling.ts';
import * as channels from './channels.ts';
import * as notifications from './notifications.ts';
import * as reports from './reports.ts';
import * as interop from './interop.ts';

export * from './system.ts';
export * from './admin.ts';
export * from './settings.ts';
export * from './spaces.ts';
export * from './targets.ts';
export * from './calendar.ts';
export * from './search.ts';
export * from './tasks.ts';
export * from './timer.ts';
export * from './timeEntries.ts';
export * from './events.ts';
export * from './routines.ts';
export * from './scheduling.ts';
export * from './channels.ts';
export * from './notifications.ts';
export * from './reports.ts';
export * from './interop.ts';

const endpointModules = [
  system,
  admin,
  settings,
  spaces,
  targets,
  calendar,
  search,
  tasks,
  timer,
  timeEntries,
  events,
  routines,
  scheduling,
  channels,
  notifications,
  reports,
  interop,
] as const;

export const allEndpoints: EndpointDefinition[] = endpointModules.flatMap((mod) =>
  Object.values(mod).filter((value): value is EndpointDefinition => isEndpoint(value)),
);

function isEndpoint(value: unknown): value is EndpointDefinition {
  return (
    typeof value === 'object' &&
    value != null &&
    'method' in value &&
    'path' in value &&
    'response' in value &&
    'scope' in value &&
    'auth' in value &&
    'idempotent' in value
  );
}
