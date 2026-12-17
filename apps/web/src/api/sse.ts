// SSE client for /stream: backoff reconnect, invalidation
// by key root, own-origin filtering, timer + notification handling.
import type { QueryClient } from '@tanstack/react-query';
import { SseEventSchema, type SseEvent } from '@prime/contracts';
import { getClientId } from './client.ts';

const STREAM_URL = '/api/v1/stream';
const MAX_RETRY = 30_000;

export interface SseHandlers {
  onTimer?: (taskId: string | null, startAt: number | null) => void;
  onNotification?: (notification: unknown) => void;
}

/**
 * Validate one SSE frame against the contract. The server encodes the full
 * typed event (including `type`) in the data payload, so a frame only counts
 * when the payload parses with `SseEventSchema` and its `type` matches the
 * frame's `event:` hint.
 */
export function parseSseFrame(type: string, raw: string): SseEvent | null {
  try {
    const parsed = SseEventSchema.safeParse(JSON.parse(raw));
    return parsed.success && parsed.data && parsed.data.type === type ? parsed.data : null;
  } catch {
    return null;
  }
}

export function startSse(queryClient: QueryClient, handlers: SseHandlers = {}): () => void {
  if (import.meta.env.VITE_FIXTURES === '1') return () => {};
  if (typeof EventSource === 'undefined') return () => {};

  let es: EventSource | null = null;
  let retry = 1000;
  let closed = false;

  function handleEvent(type: string, raw: string): void {
    const event = parseSseFrame(type, raw);
    if (!event) return;
    if (event.type === 'invalidate') {
      if (event.origin && event.origin === getClientId()) return; // ignore own origin
      for (const root of event.keys) {
        void queryClient.invalidateQueries({ queryKey: [root] });
      }
      return;
    }
    if (event.type === 'timer') {
      void queryClient.invalidateQueries({ queryKey: ['timer'] });
      handlers.onTimer?.(event.taskId, event.startAt);
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    handlers.onNotification?.(event.notification);
  }

  function connect(): void {
    if (closed) return;
    const url = `${STREAM_URL}?clientId=${encodeURIComponent(getClientId())}`;
    es = new EventSource(url);
    es.onopen = () => {
      retry = 1000;
    };
    es.onmessage = (e) => handleEvent('invalidate', e.data);
    es.addEventListener('invalidate', (e) => handleEvent('invalidate', (e as MessageEvent).data));
    es.addEventListener('timer', (e) => handleEvent('timer', (e as MessageEvent).data));
    es.addEventListener('notification', (e) =>
      handleEvent('notification', (e as MessageEvent).data),
    );
    es.onerror = () => {
      es?.close();
      if (closed) return;
      setTimeout(connect, retry);
      retry = Math.min(retry * 2, MAX_RETRY);
    };
  }

  connect();

  return () => {
    closed = true;
    es?.close();
  };
}

export type { SseEvent };
