import { logicalDayOf } from '@prime/core';
import { makeServiceCtx, type Deps } from '../services/context.ts';
import { materializeAll } from '../services/routines/materialize.ts';
import { systemRepos } from '../repos/index.ts';

const KV_PREFIX = 'materialize_day:';

/**
 * `routines.materialize` (hourly) — horizon extension for every user, at most
 * once per logical day (tracked in instance_kv per user).
 */
export async function runMaterialize(deps: Deps): Promise<void> {
  const sys = systemRepos(deps.db);
  const users = await sys.users.list();
  for (const user of users) {
    if (user.status !== 'active') continue;
    const ctx = makeServiceCtx(deps, user.id);
    try {
      const settings = await ctx.repos.settings.get();
      const today = logicalDayOf(deps.clock.now(), settings.dayBoundaries, settings.timezone);
      const key = `${KV_PREFIX}${user.id}`;
      if ((await sys.instanceKv.get(key)) === today) continue;
      await materializeAll(ctx);
      await sys.instanceKv.set(key, today);
    } catch (err) {
      ctx.logger.warn({ err, userId: user.id }, 'routine materialize failed');
    }
  }
}
