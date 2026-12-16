import type { Kysely } from 'kysely';
import { sendNotification as webpushSend } from 'web-push';
import type { PushSubscription } from '@prime/contracts';
import type { Database } from '../../db/schema.ts';
import type { DerivedKeys } from '../../crypto/secret.ts';
import type { ChannelDomain } from '../../repos/reminders.ts';
import { decryptChannelConfig } from './config.ts';
import { ensureVapidKeys } from './vapid.ts';
import type { ChannelTransport, DeliveryResult, OutboundMessage } from './deliver.ts';

export interface PushSender {
  sendNotification(subscription: PushSubscription, payload: string, options?: { TTL?: number }): Promise<unknown>;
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

export function webpushTransport(env: {
  db: Kysely<Database>;
  keys: DerivedKeys;
  sender?: PushSender;
}): ChannelTransport {
  const sender = env.sender ?? libSender;
  return {
    kind: 'webpush',
    async send(channel: ChannelDomain, message: OutboundMessage): Promise<DeliveryResult> {
      const config = decryptChannelConfig(channel, env.keys) as { deviceName?: string; subscription?: PushSubscription };
      const subscription = config.subscription;
      if (!subscription || !subscription.endpoint) return { ok: false, error: 'missing push subscription' };
      await ensureVapidKeys(env.db, env.keys);
      try {
        await sender.sendNotification(subscription, buildPushPayload(message), { TTL: 3600 });
        return { ok: true };
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          return { ok: false, error: (err as Error).message ?? 'subscription gone', gone: true };
        }
        return { ok: false, error: (err as Error).message ?? 'web push failed' };
      }
    },
  };
}
