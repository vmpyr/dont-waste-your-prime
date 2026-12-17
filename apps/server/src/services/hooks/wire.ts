import type { Deps, ServiceCtx } from '../context.ts';
import { registerJob } from '../../jobs/registry.ts';
import { runAutoSkip } from '../../jobs/autoSkip.ts';
import { runMaterialize } from '../../jobs/materialize.ts';
import { runCleanup } from '../../jobs/cleanup.ts';
import { wireReminders } from '../reminders/wire.ts';
import { wireReports } from '../reports/wire.ts';
import { wireScheduling } from '../scheduling/wire.ts';
import { ensureVapidKeys, vapidSubjectFrom } from '../notify/vapid.ts';
import * as timer from '../timer/timerService.ts';
import { itemHooks, registerItemHook, registerSettingsHook } from './index.ts';
import { taskIntervals } from '../mut.ts';

let wired = false;

/**
 * Boot wiring: subscribes the reminders, reports and scheduling services to
 * the item/settings hooks and registers every background job. The hook/job
 * registration happens once (the route registry calls this without deps at
 * import time); a later call from main.ts with deps additionally pre-warms
 * VAPID keys so GET /instance serves them from the very first request.
 */
export function wireHooks(deps?: Deps): void | Promise<void> {
  if (!wired) {
    wired = true;

    wireReminders({
      registerItemHook,
      registerSettingsHook,
      registerJob,
      startTimer: async (ctx: ServiceCtx, taskId: string) => {
        await timer.startTimer(ctx, taskId, undefined);
      },
    });
    wireReports({ registerItemHook });
    wireScheduling({
      registerJob,
      onTasksScheduled: async (ctx: ServiceCtx, taskIds: string[]) => {
        for (const id of taskIds) {
          const task = await ctx.repos.tasks.find(id);
          await itemHooks.onItemChanged(ctx, {
            ref: { kind: 'task', id },
            oldIntervals: [],
            newIntervals: task ? taskIntervals(task) : [],
          });
        }
      },
    });

    registerJob({ name: 'routines.autoSkip', cadence: 'minute', run: runAutoSkip });
    registerJob({ name: 'routines.materialize', cadence: 'hourly', run: runMaterialize });
    registerJob({ name: 'cleanup', cadence: 'daily', at: '03:00', run: runCleanup });
  }

  if (deps) {
    return ensureVapidKeys(deps.db, deps.keys, {
      subject: vapidSubjectFrom(deps.config.publicUrl, deps.config.vapidSubject),
      logger: deps.logger,
    })
      .then(() => undefined)
      .catch((err) => {
        deps.logger.warn({ err }, 'vapid key generation failed');
      });
  }
}
