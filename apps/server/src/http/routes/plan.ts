import type { Hono } from 'hono';
import type { Interval } from '@prime/contracts';
import { acceptPlan as acceptPlanEndpoint, planDayWeek as planDayWeekEndpoint } from '@prime/contracts';
import { planDayWeek } from '@prime/core/scheduling';
import { repos } from '../../repos/index.ts';
import type { Deps } from '../../services/context.ts';
import {
  buildOverallProductivity,
  collectBlocks,
  collectBusy,
  collectPlanItems,
  collectRejections,
  collectSiblings,
} from '../../services/scheduling/context.ts';
import { runAfterTasksChanged } from '../../services/scheduling/wire.ts';
import { registerEndpoint } from '../registerEndpoint.ts';

export function registerPlan(api: Hono, deps: Deps): void {
  // Plan day/week; nothing persisted until accept.
  registerEndpoint(api, deps, planDayWeekEndpoint, async (ctx, _c, input) => {
    const { items, range, settings, tz, now } = await collectPlanItems(ctx, input.body.scope);
    const [busy, { hardBlocks, softBlocks }, productivity, rejections] = await Promise.all([
      collectBusy(ctx, range, settings),
      collectBlocks(ctx, range, tz, settings),
      buildOverallProductivity(ctx, now, tz, settings),
      collectRejections(ctx, range),
    ]);
    const siblingOccurrences: Record<string, Interval[]> = {};
    for (const item of items) {
      if (item.task.minGapDays == null || item.task.minGapDays <= 0 || item.task.routineId == null) continue;
      siblingOccurrences[item.id] = await collectSiblings(ctx, item.task.routineId, range);
    }
    // "Never here" windows apply to every item being planned this session.
    const exclusions = Object.fromEntries(items.map((i) => [i.id, rejections]));
    return planDayWeek({
      scope: input.body.scope,
      now,
      tz,
      settings,
      items,
      context: { busy, hardBlocks, softBlocks, productivity, siblingOccurrences, exclusions },
      filters: input.body.filters,
    });
  });

  // Persist placements: status→scheduled + 'scheduled' activity, in one
  // transaction; non-unscheduled tasks are skipped (not an error).
  registerEndpoint(
    api,
    deps,
    acceptPlanEndpoint,
    async (ctx, _c, input) => {
      const at = ctx.clock.now();
      const accepted: string[] = [];
      const skipped: string[] = [];
      await ctx.db.transaction().execute(async (trx) => {
        const r = repos({ db: trx, userId: ctx.userId });
        for (const p of input.body.placements) {
          const task = await r.tasks.find(p.taskId);
          if (!task || task.deletedAt != null || task.status !== 'unscheduled') {
            if (task) skipped.push(task.id);
            continue;
          }
          await r.tasks.update(p.taskId, { status: 'scheduled', startAt: p.startAt, endAt: p.endAt });
          await r.taskActivity.append({
            taskId: p.taskId,
            at,
            kind: 'scheduled',
            data: { startAt: p.startAt, endAt: p.endAt },
          });
          accepted.push(p.taskId);
        }
      });
      if (accepted.length > 0) await runAfterTasksChanged(ctx, accepted);
      if (skipped.length > 0) ctx.logger.info({ skipped }, 'plan accept skipped non-unscheduled tasks');
      return { ok: true };
    },
    { invalidate: ['tasks', 'calendar'] },
  );
}
