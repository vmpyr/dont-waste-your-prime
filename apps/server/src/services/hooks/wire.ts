import type { Deps, ServiceCtx } from '../context.ts';
import { registerJob } from '../../jobs/registry.ts';
import { runAutoSkip } from '../../jobs/autoSkip.ts';
import { runMaterialize } from '../../jobs/materialize.ts';
import { runCleanup } from '../../jobs/cleanup.ts';
import { wireReminders } from '../reminders/wire.ts';
import { wireReports } from '../reports/wire.ts';
import { wireScheduling } from '../scheduling/wire.ts';
import * as timer from '../timer/timerService.ts';
import { itemHooks, registerItemHook, registerSettingsHook } from './index.ts';
import { taskIntervals } from '../mut.ts';

let wired = false;

/**
 * Boot wiring: subscribes the reminders, reports and scheduling services to
 * the item/settings hooks and registers every background job. Idempotent —
 * call once from main.ts with deps (VAPID prewarm), and again from the route
 * registry for test apps without deps.
 */
export function wireHooks(deps?: Deps): void {
  if (wired) return;
  wired = true;

  wireReminders({
    registerItemHook,
    registerSettingsHook,
    registerJob,
    startTimer: async (ctx: ServiceCtx, taskId: string) => {
      await timer.startTimer(ctx, taskId, undefined);
    },
    deps,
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
