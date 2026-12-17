import type { DerivedKeys } from '../../crypto/secret.ts';
import type { ChannelDomain } from '../../repos/reminders.ts';
import { decryptChannelConfig } from './config.ts';
import type { ChannelTransport, DeliveryResult, OutboundMessage } from './deliver.ts';
import { safeFetch, SafeFetchError, type LookupFn } from './ssrf.ts';

interface GotifyConfig {
  url?: string;
  token?: string;
}

/** Guarded-fetch failures map to generic codes; never raw URLs or messages. */
function deliveryError(err: unknown): string {
  if (err instanceof SafeFetchError) {
    return err.reason === 'unsupported' ? 'invalid_url' : 'blocked';
  }
  return 'network_error';
}

/**
 * POST /message with the token as the `X-Gotify-Key` header (never in the
 * URL). The server URL goes through the SSRF guard (DNS + address checks,
 * no redirects, timeout); failures are reported as generic codes.
 */
export function gotifyTransport(env: {
  keys: DerivedKeys;
  publicUrl: string;
  fetchFn?: typeof fetch;
  lookupFn?: LookupFn;
  allowPrivate?: boolean;
  timeoutMs?: number;
}): ChannelTransport {
  return {
    kind: 'gotify',
    async send(channel: ChannelDomain, message: OutboundMessage): Promise<DeliveryResult> {
      const config = decryptChannelConfig(channel, env.keys) as GotifyConfig;
      const base = (config.url ?? '').replace(/\/+$/, '');
      const token = config.token;
      if (!base || !token) return { ok: false, error: 'missing url or token' };
      try {
        const res = await safeFetch(
          `${base}/message`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Gotify-Key': token,
            },
            body: JSON.stringify({
              title: message.title,
              message: message.body,
              priority: 5,
              extras: { 'client::notification': { click: { url: message.url } } },
            }),
          },
          {
            allowPrivate: env.allowPrivate,
            timeoutMs: env.timeoutMs,
            fetchFn: env.fetchFn,
            lookupFn: env.lookupFn,
          },
        );
        return res.ok ? { ok: true } : { ok: false, error: 'network_error' };
      } catch (err) {
        return { ok: false, error: deliveryError(err) };
      }
    },
  };
}