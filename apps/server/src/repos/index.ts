import type { Kysely } from 'kysely';
import type { Database } from '../db/schema.ts';
import type { ScopedCtx } from './mappers.ts';
import { settingsRepo } from './settings.ts';
import { spacesRepo } from './spaces.ts';
import { tasksRepo } from './tasks.ts';
import { activityRepo, timeEntriesRepo } from './activity.ts';
import { eventsRepo } from './events.ts';
import { routinesRepo } from './routines.ts';
import { blocksRepo, suggestionRejectionsRepo } from './blocks.ts';
import {
  notificationChannelsRepo,
  notificationsRepo,
  reminderInstancesRepo,
} from './reminders.ts';
import { reportsRepo } from './reports.ts';
import { systemRepos } from './system.ts';

export interface Repos {
  settings: ReturnType<typeof settingsRepo>;
  spaces: ReturnType<typeof spacesRepo>;
  tasks: ReturnType<typeof tasksRepo>;
  taskActivity: ReturnType<typeof activityRepo>;
  timeEntries: ReturnType<typeof timeEntriesRepo>;
  events: ReturnType<typeof eventsRepo>;
  routines: ReturnType<typeof routinesRepo>;
  blocks: ReturnType<typeof blocksRepo>;
  suggestionRejections: ReturnType<typeof suggestionRejectionsRepo>;
  reminderInstances: ReturnType<typeof reminderInstancesRepo>;
  notificationChannels: ReturnType<typeof notificationChannelsRepo>;
  notifications: ReturnType<typeof notificationsRepo>;
  weeklyReports: ReturnType<typeof reportsRepo>;
}

/**
 * User-scoped repos — every query is implicitly `where user_id = ctx.userId`
 * Pass the same executor (db or a transaction) for
 * multi-statement operations so they can run inside `db.transaction()`.
 */
export function repos(ctx: ScopedCtx): Repos {
  return {
    settings: settingsRepo(ctx),
    spaces: spacesRepo(ctx),
    tasks: tasksRepo(ctx),
    taskActivity: activityRepo(ctx),
    timeEntries: timeEntriesRepo(ctx),
    events: eventsRepo(ctx),
    routines: routinesRepo(ctx),
    blocks: blocksRepo(ctx),
    suggestionRejections: suggestionRejectionsRepo(ctx),
    reminderInstances: reminderInstancesRepo(ctx),
    notificationChannels: notificationChannelsRepo(ctx),
    notifications: notificationsRepo(ctx),
    weeklyReports: reportsRepo(ctx),
  };
}

export type SystemRepos = ReturnType<typeof systemRepos>;

export { systemRepos } from './system.ts';
export type { Executor, ScopedCtx } from './mappers.ts';
export type { DbHandle } from '../db/dialect.ts';
export type { Database } from '../db/schema.ts';

// Re-export the executor type for service signatures without reaching into db/.
export type DbExecutor = Kysely<Database>;