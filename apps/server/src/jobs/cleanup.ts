import { makeServiceCtx, type Deps } from '../services/context.ts';
import { systemRepos } from '../repos/index.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * `cleanup` (daily 03:00 server time) — every purge in the book:
 * soft-deleted > 30d, expired sessions/invites/resets, applied_mutations > 7d,
 * notifications > 90d, idle auth_throttle > 24h, pending_deletion users > 7d.
 */
export async function runCleanup(deps: Deps): Promise<void> {
  const now = deps.clock.now();
  const sys = systemRepos(deps.db);
  await sys.purgeSoftDeleted(now - 30 * DAY);
  await sys.sessions.deleteExpired(now);
  await sys.invites.purgeExpired(now);
  await sys.passwordResets.purgeExpired(now);
  await sys.usedActionNonces.purgeExpired(now);
  await sys.appliedMutations.purge(now - 7 * DAY);
  await sys.notifications.purgeOld(now - 90 * DAY);
  await sys.authThrottle.deleteIdle(now - DAY);

  const users = await sys.users.list();
  for (const user of users) {
    if (user.status !== 'pending_deletion') continue;
    if (user.deletionRequestedAt == null || user.deletionRequestedAt >= now - 7 * DAY) continue;
    const ctx = makeServiceCtx(deps, user.id);
    await ctx.repos.notifications.purge(now - 90 * DAY);
    await sys.users.hardDelete(user.id);
    await sys.instanceKv.delete(`materialize_day:${user.id}`);
  }
}
