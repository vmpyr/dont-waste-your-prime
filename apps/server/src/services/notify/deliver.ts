import type { Kysely } from 'kysely';
import type { ChannelKind } from '@prime/contracts';
import type { Database } from '../../db/schema.ts';
import type { DerivedKeys } from '../../crypto/secret.ts';
import type { ChannelDomain } from '../../repos/reminders.ts';
import type { ServiceCtx } from '../context.ts';
import { ChannelConfigError, decryptChannelConfig } from './config.ts';
import { webpushTransport, type PushSender } from './webpush.ts';
import { ntfyTransport } from './ntfy.ts';
import { gotifyTransport } from './gotify.ts';
import { vapidSubjectFrom } from './vapid.ts';
import type { LookupFn } from './ssrf.ts';

/** last_error text when a channel config can't be decrypted (secret key changed). */
export const CONFIG_UNREADABLE_MSG = "Config can't be decrypted — re-enter it";

/** Everything a transport needs to render + send one alert. */
export interface OutboundMessage {
  nid: string;
  title: string;
  body: string;
  /** Deep link `${PUBLIC_URL}/calendar?item=<kind>:<id>[@occ]`. */
  url: string;
  /** `url` + `&complete=1` — "Mark done" opens the completion popover. */
  completeUrl: string;
  snoozeToken: string;
  /** start_timer is web-push-excluded (exactly 2 actions) and only for tasks. */
  startTimerToken: string | null;
}

export interface DeliveryResult {
  ok: boolean;
  error?: string;
  /** Web Push 404/410 — the channel must be removed. */
  gone?: boolean;
}

export interface ChannelTransport {
  readonly kind: ChannelKind;
  send(channel: ChannelDomain, message: OutboundMessage): Promise<DeliveryResult>;
}

export interface TransportEnv {
  db: Kysely<Database>;
  keys: DerivedKeys;
  publicUrl: string;
  /** Explicit VAPID contact; default derived from publicUrl's host. */
  vapidSubject?: string;
  /** PRIME_NOTIFY_ALLOW_PRIVATE — permit LAN ntfy/gotify targets. */
  notifyAllowPrivate?: boolean;
  /** Test seam: replaces global fetch. */
  fetchFn?: typeof fetch;
  /** Test seam: replaces the DNS resolver. */
  lookupFn?: LookupFn;
  /** Test seam: replaces the web-push sender. */
  pushSender?: PushSender;
}

export function makeTransports(env: TransportEnv): Record<ChannelKind, ChannelTransport> {
  const subject = vapidSubjectFrom(env.publicUrl, env.vapidSubject);
  return {
    webpush: webpushTransport({
      db: env.db,
      keys: env.keys,
      sender: env.pushSender,
      subject,
      lookupFn: env.lookupFn,
      allowPrivate: env.notifyAllowPrivate,
    }),
    ntfy: ntfyTransport({
      keys: env.keys,
      publicUrl: env.publicUrl,
      fetchFn: env.fetchFn,
      lookupFn: env.lookupFn,
      allowPrivate: env.notifyAllowPrivate,
    }),
    gotify: gotifyTransport({
      keys: env.keys,
      publicUrl: env.publicUrl,
      fetchFn: env.fetchFn,
      lookupFn: env.lookupFn,
      allowPrivate: env.notifyAllowPrivate,
    }),
  };
}

/**
 * Fan a message out to the given enabled channels: record `last_error` per
 * channel, and hard-drop a web-push channel whose endpoint is gone (404/410).
 * A channel whose config can't be decrypted is skipped with a clear error.
 */
export async function deliverMessage(
  ctx: ServiceCtx,
  transports: Record<ChannelKind, ChannelTransport>,
  channels: ChannelDomain[],
  message: OutboundMessage,
): Promise<void> {
  for (const channel of channels) {
    if (!channel.enabled) continue;
    let result: DeliveryResult;
    try {
      result = await transports[channel.kind].send(channel, message);
    } catch (err) {
      result =
        err instanceof ChannelConfigError
          ? { ok: false, error: CONFIG_UNREADABLE_MSG }
          : { ok: false, error: 'delivery failed' };
    }
    if (result.gone) {
      await ctx.repos.notificationChannels.update(channel.id, {
        lastError: result.error ?? 'subscription removed',
      });
      await ctx.repos.notificationChannels.softDelete(channel.id);
      continue;
    }
    await ctx.repos.notificationChannels.update(channel.id, {
      lastError: result.ok ? null : (result.error ?? 'delivery failed'),
    });
  }
}

/** Channel ids a rule wants: 'all' or an explicit list (missing ids dropped). */
export async function resolveRuleChannels(
  ctx: ServiceCtx,
  spec: 'all' | string[],
): Promise<ChannelDomain[]> {
  if (spec === 'all') return ctx.repos.notificationChannels.list();
  const out: ChannelDomain[] = [];
  for (const id of spec) {
    const channel = await ctx.repos.notificationChannels.find(id);
    if (channel) out.push(channel);
  }
  return out;
}

export { decryptChannelConfig };
