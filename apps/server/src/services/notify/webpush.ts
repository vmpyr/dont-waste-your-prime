import type { Kysely } from 'kysely';
import { sendNotification as webpushSend } from 'web-push';
import type { Logger } from 'pino';
import type { PushSubscription } from '@prime/contracts';
import type { Database } from '../../db/schema.ts';
import type { DerivedKeys } from '../../crypto/secret.ts';
import type { ChannelDomain } from '../../repos/reminders.ts';
import { decryptChannelConfig } from './config.ts';
import { ensureVapidKeys } from './vapid.ts';
import type { ChannelTransport, DeliveryResult, OutboundMessage } from './deliver.ts';
import { checkTargetUrl, type LookupFn } from './ssrf.ts';

export interface PushSender {
  sendNotification(
    subscription: PushSubscription,
    payload: string,
    options?: { TTL?: number },
  ): Promise<unknown>;
}

const libSender: PushSender = {
  sendNotification: (subscription, payload, options) => webpushSend(subscription, payload, options),
};

/** Exactly 2 actions; `tokens.snooze_10m` drives the service worker's snooze fetch. */
export function buildPushPayload(message: OutboundMessage): string {
  return JSON.stringify({
    nid: message.nid,
    title: message.title,
    body: message.body,
    url: message.url,
    actions: [
      { action: 'done', title: 'Mark done' },
      { action: 'snooze', title: 'Snooze 10m' },
    ],
    tokens: { snooze_10m: message.snoozeToken },
  });
}

/** Reject endpoints that are not https or resolve to a private/loopback host. */
export async function checkPushEndpoint(
  endpoint: string,
  opts: { allowPrivate?: boolean; lookupFn?: LookupFn },
): Promise<'ok' | 'invalid_url' | 'blocked'> {
  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    return 'invalid_url';
  }
  if (parsed.protocol !== 'https:') return 'invalid_url';
  const check = await checkTargetUrl(endpoint, opts);
  return check.ok ? 'ok' : check.reason;
}

export function webpushTransport(env: {
  db: Kysely<Database>;
  keys: DerivedKeys;
  sender?: PushSender;
  subject?: string;
  logger?: Logger;
  lookupFn?: LookupFn;
  allowPrivate?: boolean;
}): ChannelTransport {
  const sender = env.sender ?? libSender;
  return {
    kind: 'webpush',
    async send(channel: ChannelDomain, message: OutboundMessage): Promise<DeliveryResult> {
      const config = decryptChannelConfig(channel, env.keys) as {
        deviceName?: string;
        subscription?: PushSubscription;
      };
      const subscription = config.subscription;
      if (!subscription || !subscription.endpoint)
        return { ok: false, error: 'missing push subscription' };
      const check = await checkPushEndpoint(subscription.endpoint, {
        allowPrivate: env.allowPrivate,
        lookupFn: env.lookupFn,
      });
      if (check !== 'ok') return { ok: false, error: check };
      await ensureVapidKeys(env.db, env.keys, { subject: env.subject, logger: env.logger });
      try {
        await sender.sendNotification(subscription, buildPushPayload(message), { TTL: 3600 });
        return { ok: true };
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          return { ok: false, error: 'subscription gone', gone: true };
        }
        return { ok: false, error: 'web push failed' };
      }
    },
  };
}