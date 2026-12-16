import { NOTIFY_ACTIONS, type NotifyAction, type SnoozePreset } from '@prime/contracts';
import { signActionToken, verifyActionToken, type ActionPayload } from '../../crypto/hmac.ts';
import type { DerivedKeys } from '../../crypto/secret.ts';
import { sha256Hex } from '../../crypto/tokens.ts';
import { systemRepos } from '../../repos/index.ts';
import type { Deps, ServiceCtx } from '../context.ts';

const TOKEN_TTL_MS = 48 * 60 * 60 * 1000;

/** `{uid,nid,action,exp:+48h}` HMAC token for `/notify/action?t=`. */
export function issueActionToken(keys: DerivedKeys, uid: string, nid: string, action: NotifyAction, now: number): string {
  return signActionToken({ uid, nid, action, exp: now + TOKEN_TTL_MS }, keys.hmacKey);
}

export function verifyNotifyToken(keys: DerivedKeys, token: string, now: number): ActionPayload | null {
  const payload = verifyActionToken(token, keys.hmacKey, now);
  if (!payload || !NOTIFY_ACTIONS.includes(payload.action as NotifyAction)) return null;
  return payload;
}

// start_timer needs the timer service; supplied via
// wireReminders(api). Fallback-safe: the action errors until wired.
export type StartTimerFn = (ctx: ServiceCtx, taskId: string) => Promise<void>;

let startTimerFn: StartTimerFn | null = null;

export function setStartTimer(fn: StartTimerFn | null): void {
  startTimerFn = fn;
}

export function getStartTimer(): StartTimerFn | null {
  return startTimerFn;
}

export const SNOOZE_PRESET_FOR: Record<Exclude<NotifyAction, 'start_timer'>, SnoozePreset> = {
  snooze_10m: '10m',
  snooze_1h: '1h',
  snooze_tomorrow: 'tomorrow',
};

// ---- progressive backoff on auth_throttle; mirrors services/auth ----

export interface ThrottleResult {
  allowed: boolean;
  retryAfterSec?: number;
}

export async function checkThrottle(deps: Deps, key: string): Promise<ThrottleResult> {
  const entry = await systemRepos(deps.db).authThrottle.get(key);
  if (entry && entry.nextAllowedAt > deps.clock.now()) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.nextAllowedAt - deps.clock.now()) / 1000) };
  }
  return { allowed: true };
}

export async function recordThrottleFailure(deps: Deps, key: string): Promise<void> {
  const entry = await systemRepos(deps.db).authThrottle.get(key);
  const failures = (entry?.failures ?? 0) + 1;
  let nextAllowedAt = 0;
  if (failures > 5) nextAllowedAt = deps.clock.now() + Math.min(2 ** (failures - 5), 60) * 1000;
  await systemRepos(deps.db).authThrottle.upsert(key, failures, nextAllowedAt);
}

export async function resetThrottle(deps: Deps, key: string): Promise<void> {
  await systemRepos(deps.db).authThrottle.delete(key);
}

export function notifyActionThrottleKey(ip: string): string {
  return sha256Hex(`${ip}|notify/action`);
}
