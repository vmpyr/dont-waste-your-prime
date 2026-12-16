import type { DerivedKeys } from '../../crypto/secret.ts';
import type { ChannelDomain } from '../../repos/reminders.ts';
import { decryptChannelConfig } from './config.ts';
import type { ChannelTransport, DeliveryResult, OutboundMessage } from './deliver.ts';

interface NtfyConfig {
  server?: string;
  topic?: string;
  token?: string;
}

/** JSON publish with a click URL + view/http actions (incl. Start timer). */
export function ntfyTransport(env: { keys: DerivedKeys; publicUrl: string; fetchFn?: typeof fetch }): ChannelTransport {
  const doFetch = env.fetchFn ?? globalThis.fetch;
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
        const res = await doFetch(`${server}/${encodeURIComponent(topic)}`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            topic,
            title: message.title,
            message: message.body,
            click: message.url,
            actions,
          }),
        });
        return res.ok ? { ok: true } : { ok: false, error: `ntfy responded ${res.status}` };
      } catch (err) {
        return { ok: false, error: (err as Error).message ?? 'ntfy request failed' };
      }
    },
  };
}
