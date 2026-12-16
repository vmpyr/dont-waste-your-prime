import type { Kysely } from 'kysely';
import type { ChannelKind } from '@prime/contracts';
import type { Database } from '../../db/schema.ts';
import type { DerivedKeys } from '../../crypto/secret.ts';
import type { ChannelDomain } from '../../repos/reminders.ts';
import type { ServiceCtx } from '../context.ts';
import { decryptChannelConfig } from './config.ts';
import { webpushTransport, type PushSender } from './webpush.ts';
import { ntfyTransport } from './ntfy.ts';
import { gotifyTransport } from './gotify.ts';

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
  /** Test seam: replaces global fetch. */
  fetchFn?: typeof fetch;
  /** Test seam: replaces the web-push sender. */
  pushSender?: PushSender;
}

export function makeTransports(env: TransportEnv): Record<ChannelKind, ChannelTransport> {
  return {
    webpush: webpushTransport({ db: env.db, keys: env.keys, sender: env.pushSender }),
    ntfy: ntfyTransport({ keys: env.keys, publicUrl: env.publicUrl, fetchFn: env.fetchFn }),
    gotify: gotifyTransport({ keys: env.keys, publicUrl: env.publicUrl, fetchFn: env.fetchFn }),
  };
}

/**
 * Fan a message out to the given enabled channels: record `last_error` per
 * channel, and hard-drop a web-push channel whose endpoint is gone (404/410).
 */
export async function deliverMessage(
  ctx: ServiceCtx,
  transports: Record<ChannelKind, ChannelTransport>,
  channels: ChannelDomain[],
  message: OutboundMessage,
): Promise<void> {
  for (const channel of channels) {
    if (!channel.enabled) continue;
    const result = await transports[channel.kind].send(channel, message);
    if (result.gone) {
      await ctx.repos.notificationChannels.update(channel.id, { lastError: result.error ?? 'subscription removed' });
      await ctx.repos.notificationChannels.softDelete(channel.id);
      continue;
    }
    await ctx.repos.notificationChannels.update(channel.id, { lastError: result.ok ? null : (result.error ?? 'delivery failed') });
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
