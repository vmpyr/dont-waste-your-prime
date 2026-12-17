import type { Interval, ReminderItemRef, UserSettings } from '@prime/contracts';
import type { Deps, ServiceCtx } from '../context.ts';
import { setStartTimer, type StartTimerFn } from '../notify/actions.ts';
import { ensureVapidKeys, vapidSubjectFrom } from '../notify/vapid.ts';
import { remindersDispatch } from '../../jobs/remindersDispatch.ts';
import { remindersExtend } from '../../jobs/remindersExtend.ts';
import { extendHorizons, recomputeFor } from './compute.ts';

/** Structural match of the server hook/job registries (injected, not imported). */
export interface RemindersWireApi {
  registerItemHook: (
    hook: (
      ctx: ServiceCtx,
      change: { ref: ReminderItemRef; oldIntervals: Interval[]; newIntervals: Interval[] },
    ) => void | Promise<void>,
  ) => void;
  registerSettingsHook?: (
    hook: (
      ctx: ServiceCtx,
      change: { prev: UserSettings; next: UserSettings },
    ) => void | Promise<void>,
  ) => void;
  registerJob: (job: {
    name: string;
    cadence: string | number;
    run: (deps: Deps) => unknown;
  }) => void;
  /** Timer service — used by the `start_timer` notify action. */
  startTimer?: StartTimerFn;
  /** Optional boot-time deps: pre-warms VAPID keys so GET /instance serves them. */
  deps?: Deps;
}

/**
 * Wire reminders into the server's hook registry + scheduler. Called once at
 * booted by the app entry; depends on injection instead of importing the
 * hook/job modules directly.
 */
export function wireReminders(api: RemindersWireApi): void {
  api.registerItemHook(async (ctx, change) => {
    try {
      await recomputeFor(ctx, change.ref);
    } catch (err) {
      ctx.logger.warn({ err, ref: change.ref }, 'reminder recompute failed');
    }
  });
  api.registerSettingsHook?.((ctx) => extendHorizons(ctx));
  api.registerJob({ name: 'reminders.dispatch', cadence: 'tick', run: remindersDispatch });
  api.registerJob({ name: 'reminders.extend', cadence: 'hourly', run: remindersExtend });
  setStartTimer(api.startTimer ?? null);
  if (api.deps) {
    void ensureVapidKeys(api.deps.db, api.deps.keys, {
      subject: vapidSubjectFrom(api.deps.config.publicUrl, api.deps.config.vapidSubject),
      logger: api.deps.logger,
    }).catch((err) => api.deps?.logger.warn({ err }, 'vapid key generation failed'));
  }
}
