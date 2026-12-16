import type { DerivedKeys } from '../../crypto/secret.ts';
import type { ChannelDomain } from '../../repos/reminders.ts';
import { decryptChannelConfig } from './config.ts';
import type { ChannelTransport, DeliveryResult, OutboundMessage } from './deliver.ts';

interface GotifyConfig {
  url?: string;
  token?: string;
}

/** POST /message?token=…; Gotify has no action buttons, click opens the app. */
export function gotifyTransport(env: { keys: DerivedKeys; publicUrl: string; fetchFn?: typeof fetch }): ChannelTransport {
  const doFetch = env.fetchFn ?? globalThis.fetch;
  return {
    kind: 'gotify',
    async send(channel: ChannelDomain, message: OutboundMessage): Promise<DeliveryResult> {
      const config = decryptChannelConfig(channel, env.keys) as GotifyConfig;
      const base = (config.url ?? '').replace(/\/+$/, '');
      const token = config.token;
      if (!base || !token) return { ok: false, error: 'missing url or token' };
      try {
        const res = await doFetch(`${base}/message?token=${encodeURIComponent(token)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: message.title,
            message: message.body,
            priority: 5,
            extras: { 'client::notification': { click: { url: message.url } } },
          }),
        });
        return res.ok ? { ok: true } : { ok: false, error: `gotify responded ${res.status}` };
      } catch (err) {
        return { ok: false, error: (err as Error).message ?? 'gotify request failed' };
      }
    },
  };
}
