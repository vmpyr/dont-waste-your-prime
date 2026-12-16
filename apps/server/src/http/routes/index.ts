import type { Hono } from 'hono';
import type { Deps } from '../../services/context.ts';
import { wireHooks } from '../../services/hooks/wire.ts';
import { registerInstance } from './instance.ts';
import { registerAuth } from './auth.ts';
import { registerAdmin } from './admin.ts';
import { registerStream } from './stream.ts';
import { registerSettings } from './settings.ts';
import { registerSpaces } from './spaces.ts';
import { registerTargets } from './targets.ts';
import { registerCalendar } from './calendar.ts';
import { registerSearch } from './search.ts';
import { registerTasks } from './tasks.ts';
import { registerTimer } from './timer.ts';
import { registerTimeEntries } from './timeEntries.ts';
import { registerEvents } from './events.ts';
import { registerRoutines } from './routines.ts';
import { registerSuggest } from './suggest.ts';
import { registerPlan } from './plan.ts';
import { registerBlocks } from './blocks.ts';
import { registerSchedulingContext } from './schedulingContext.ts';
import { registerChannels } from './channels.ts';
import { registerNotifications } from './notifications.ts';
import { registerNotify } from './notify.ts';
import { registerReports } from './reports.ts';
import { registerIcs } from './ics.ts';
import { registerImport } from './import.ts';
import { registerExport } from './export.ts';
import { registerTokens } from './tokens.ts';
import { registerAccount } from './account.ts';

/**
 * Route registry. Each module exports `register<X>(app, deps)`. Other WPs add
 * one import + one entry below to mount their route group without touching
 * `app.ts`. (The public `/ics` feed lives outside `/api/v1`; see routes/ics.ts.)
 */
export type RouteModule = (api: Hono, deps: Deps) => void;

// Cross-service hook + job wiring (idempotent; main.ts wires again with deps).
wireHooks();

export const routeModules: RouteModule[] = [
  registerInstance,
  registerAuth,
  registerAdmin,
  registerStream,
  registerSettings,
  registerSpaces,
  registerTargets,
  registerCalendar,
  registerSearch,
  registerTasks,
  registerTimer,
  registerTimeEntries,
  registerEvents,
  registerRoutines,
  registerSuggest,
  registerPlan,
  registerBlocks,
  registerSchedulingContext,
  registerChannels,
  registerNotifications,
  registerNotify,
  registerReports,
  registerIcs,
  registerImport,
  registerExport,
  registerTokens,
  registerAccount,
];
