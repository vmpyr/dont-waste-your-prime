import { transition } from '@prime/core';
import { makeServiceCtx, type Deps } from '../services/context.ts';
import { itemHooks } from '../services/hooks/index.ts';
import { taskIntervals } from '../services/mut.ts';
import { fromTaskLikePatch, toTaskLike } from '../services/tasks/mapping.ts';
import { repos, systemRepos } from '../repos/index.ts';

/**
 * `routines.autoSkip` (every minute) — fixed occurrences whose end + grace +
 * autoSkipAfter has passed are skipped with reason `no_reason`, autoSkipped=1.
 */
export async function runAutoSkip(deps: Deps): Promise<void> {
  const now = deps.clock.now();
  const candidates = await systemRepos(deps.db).occurrencesToAutoSkip(now, 100);
  for (const cand of candidates) {
    const ctx = makeServiceCtx(deps, cand.userId);
    try {
      const settings = await ctx.repos.settings.get();
      const threshold = cand.endAt + (settings.missedGraceMin + settings.autoSkipAfterMin) * 60000;
      if (threshold >= now) continue;
      const task = await ctx.repos.tasks.find(cand.taskId);
      if (!task || task.routineId == null || task.periodKey != null) continue;
      const result = transition(toTaskLike(task), { type: 'autoSkip' }, { now });
      if (!result.ok) continue;
      await ctx.db.transaction().execute(async (trx) => {
        const r = repos({ db: trx, userId: cand.userId });
        await r.tasks.update(cand.taskId, fromTaskLikePatch(result.patch as Record<string, unknown>));
        for (const a of result.activity) {
          await r.taskActivity.append({ taskId: cand.taskId, at: a.at, kind: a.kind, data: a.data });
        }
      });
      await itemHooks.onItemChanged(ctx, {
        ref: { kind: 'task', id: cand.taskId },
        oldIntervals: taskIntervals(task),
        newIntervals: [],
      });
    } catch (err) {
      ctx.logger.warn({ err, taskId: cand.taskId }, 'auto-skip failed');
    }
  }
}
