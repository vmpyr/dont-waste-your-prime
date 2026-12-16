import { dayStartInstant, logicalDayOf } from '@prime/core/time';
import { systemRepos } from '../repos/index.ts';
import type { Deps } from '../services/context.ts';
import { makeServiceCtx } from '../services/context.ts';
import { runLearnBreaksForUser } from '../services/scheduling/learn.ts';

const RUN_OFFSET_MS = 5 * 60000;
const LAST_RUN_PREFIX = 'learn_last:';

/**
 * `learn.breaks` — hourly; per user once per logical day once local time
 * passes dayStart + 5m. Last run is tracked in instance_kv `learn_last:<userId>`
 * (the logical-day date string).
 */
export async function runLearnBreaksJob(deps: Deps): Promise<void> {
  const kv = systemRepos(deps.db).instanceKv;
  const users = await systemRepos(deps.db).users.list();
  for (const u of users) {
    if (u.status !== 'active') continue;
    const ctx = makeServiceCtx(deps, u.id);
    const settings = await ctx.repos.settings.get();
    const tz = settings.timezone;
    const s = settings.dayBoundaries;
    const now = deps.clock.now();
    const today = logicalDayOf(now, s, tz);
    if (now < dayStartInstant(today, s, tz) + RUN_OFFSET_MS) continue;
    const last = await kv.get(LAST_RUN_PREFIX + u.id);
    if (last === today) continue;
    try {
      await runLearnBreaksForUser(ctx);
    } catch (err) {
      deps.logger.error({ userId: u.id, err }, 'learn.breaks failed');
      continue;
    }
    await kv.set(LAST_RUN_PREFIX + u.id, today);
    deps.bus.publish(u.id, { type: 'invalidate', keys: ['blocks', 'calendar'] });
  }
}
