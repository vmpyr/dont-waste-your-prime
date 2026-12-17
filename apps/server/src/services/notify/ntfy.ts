import type { DerivedKeys } from '../../crypto/secret.ts';
import type { ChannelDomain } from '../../repos/reminders.ts';
import { decryptChannelConfig } from './config.ts';
import type { ChannelTransport, DeliveryResult, OutboundMessage } from './deliver.ts';
import { safeFetch, SafeFetchError, type LookupFn } from './ssrf.ts';

interface NtfyConfig {
  server?: string;
  topic?: string;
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
 * JSON publish to the server root (ntfy's API): POST `{topic, title, message,
 * click, actions}` with the topic in the body — posting JSON to `/<topic>`
 * would make ntfy show the raw JSON as the message text. The server URL goes
 * through the SSRF guard (DNS + address checks, no redirects, timeout);
 * failures are reported as generic codes.
 */
export function ntfyTransport(env: {
  keys: DerivedKeys;
  publicUrl: string;
  fetchFn?: typeof fetch;
  lookupFn?: LookupFn;
  allowPrivate?: boolean;
  timeoutMs?: number;
}): ChannelTransport {
  return {
    kind: 'ntfy',
    async send(channel: ChannelDomain, message: OutboundMessage): Promise<DeliveryResult> {
      const config = decryptChannelConfig(channel, env.keys) as NtfyConfig;
      const server = (config.server ?? '').replace(/\/+$/, '');
      const topic = config.topic ?? '';
      if (!server || !topic) return { ok: false, error: 'missing server or topic' };
      const actions: Record<string, unknown>[] = [
        { action: 'view', label: 'Mark done', url: message.completeUrl },
        {
          action: 'http',
          label: 'Snooze 10m',
          url: `${env.publicUrl}/api/v1/notify/action?t=${message.snoozeToken}`,
          method: 'POST',
        },
      ];
      if (message.startTimerToken != null) {
        actions.push({
          action: 'http',
          label: 'Start timer',
          url: `${env.publicUrl}/api/v1/notify/action?t=${message.startTimerToken}`,
          method: 'POST',
        });
      }
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (config.token) headers.Authorization = `Bearer ${config.token}`;
      try {
        const res = await safeFetch(
          `${server}/`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              topic,
              title: message.title,
              message: message.body,
              click: message.url,
              actions,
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
