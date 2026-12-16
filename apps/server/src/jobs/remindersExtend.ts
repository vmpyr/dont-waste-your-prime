import { makeServiceCtx, type Deps } from '../services/context.ts';
import { extendHorizons } from '../services/reminders/compute.ts';
import { systemRepos } from '../repos/index.ts';

/**
 * `reminders.extend` — every user with recurring reminder targets gets
 * `extendHorizons` so the now→now+14d horizon slides forward hourly.
 */
export async function remindersExtend(deps: Deps): Promise<void> {
  const targets = await systemRepos(deps.db).listRecurringReminderTargets();
  const userIds = new Set(targets.map((t) => t.userId));
  for (const userId of userIds) {
    const ctx = makeServiceCtx(deps, userId);
    try {
      await extendHorizons(ctx);
    } catch (err) {
      ctx.logger.warn({ err, userId }, 'reminder extend failed');
    }
  }
}
