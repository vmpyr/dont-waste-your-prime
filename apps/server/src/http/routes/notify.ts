import type { Hono } from 'hono';
import { notifyAction as notifyActionEp, ApiError, type NotifyAction } from '@prime/contracts';
import { clientIp } from '../middleware/auth.ts';
import { makeServiceCtx, type Deps } from '../../services/context.ts';
import {
  checkThrottle,
  getStartTimer,
  notifyActionThrottleKey,
  recordThrottleFailure,
  resetThrottle,
  SNOOZE_PRESET_FOR,
  verifyNotifyToken,
} from '../../services/notify/actions.ts';
import { snoozeNotification } from '../../services/reminders/compute.ts';
import { systemRepos } from '../../repos/index.ts';
import { registerEndpoint } from '../registerEndpoint.ts';

/**
 * No-session HMAC action tokens: `POST /notify/action?t=<signed>`.
 * Throttled per ip|endpoint on auth_throttle; each nonce is single-use and
 * only active accounts may act.
 */
export function registerNotify(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, notifyActionEp, async (_ctx, c, input) => {
    const key = notifyActionThrottleKey(clientIp(c));
    const throttle = await checkThrottle(deps, key);
    if (!throttle.allowed) {
      throw new ApiError('rate_limited', 'Too many attempts', {
        retryAfter: throttle.retryAfterSec,
      });
    }
    const payload = verifyNotifyToken(deps.keys, input.query.t, deps.clock.now());
    if (!payload) {
      await recordThrottleFailure(deps, key);
      throw new ApiError('token_invalid', 'Invalid or expired action token');
    }
    await resetThrottle(deps, key);

    const user = await systemRepos(deps.db).users.findById(payload.uid);
    if (!user || user.status !== 'active') {
      throw new ApiError('token_invalid', 'Invalid or expired action token');
    }

    const ctx = makeServiceCtx(deps, payload.uid);
    const now = ctx.clock.now();

    // Claim the nonce atomically right before acting — a second use of the
    // same token is rejected with 410.
    const claim = async (): Promise<void> => {
      const ok = await systemRepos(deps.db).usedActionNonces.claim(payload.nonce, payload.exp);
      if (!ok) throw new ApiError('token_invalid', 'Action token already used');
    };

    if (payload.action === 'start_timer') {
      const notification = await ctx.repos.notifications.find(payload.nid);
      if (!notification || notification.itemKind !== 'task' || notification.itemId == null) {
        throw new ApiError('not_found', 'Notification not found');
      }
      const start = getStartTimer();
      if (!start) throw new ApiError('internal', 'start_timer is not wired');
      await claim();
      await start(ctx, notification.itemId);
      await ctx.repos.notifications.markRead(payload.nid, now);
      return { ok: true as const };
    }

    await claim();
    const notification = await snoozeNotification(ctx, payload.nid, {
      preset: SNOOZE_PRESET_FOR[payload.action as Exclude<NotifyAction, 'start_timer'>],
    });
    if (!notification) throw new ApiError('not_found', 'Notification not found');
    ctx.bus.publish(payload.uid, { type: 'invalidate', keys: ['notifications', 'upcoming'] });
    return { ok: true as const };
  });
}
