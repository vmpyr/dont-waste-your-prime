// SSE client for /stream: backoff reconnect, invalidation
// by key root, own-origin filtering, timer + notification handling.
import type { QueryClient } from '@tanstack/react-query';
import {
  InvalidateEventSchema,
  NotificationEventSchema,
  TimerEventSchema,
  type SseEvent,
} from '@prime/contracts';
import { getClientId } from './client.ts';

const STREAM_URL = '/api/v1/stream';
const MAX_RETRY = 30_000;

export interface SseHandlers {
  onTimer?: (taskId: string | null, startAt: number | null) => void;
  onNotification?: (notification: unknown) => void;
}

export function startSse(queryClient: QueryClient, handlers: SseHandlers = {}): () => void {
  if (import.meta.env.VITE_FIXTURES === '1') return () => {};
  if (typeof EventSource === 'undefined') return () => {};

  let es: EventSource | null = null;
  let retry = 1000;
  let closed = false;

  function parse<T>(raw: string, schema: { safeParse(v: unknown): { success: boolean; data?: T } }): T | null {
    try {
      const parsed = schema.safeParse(JSON.parse(raw));
      return parsed.success && parsed.data ? parsed.data : null;
    } catch {
      return null;
    }
  }

  function handleEvent(type: string, raw: string): void {
    if (type === 'invalidate') {
      const event = parse(raw, InvalidateEventSchema);
      if (!event) return;
      if (event.origin && event.origin === getClientId()) return; // ignore own origin
      for (const root of event.keys) {
        void queryClient.invalidateQueries({ queryKey: [root] });
      }
      return;
    }
    if (type === 'timer') {
      const event = parse(raw, TimerEventSchema);
      if (!event) return;
      void queryClient.invalidateQueries({ queryKey: ['timer'] });
      handlers.onTimer?.(event.taskId, event.startAt);
      return;
    }
    if (type === 'notification') {
      const event = parse(raw, NotificationEventSchema);
      if (!event) return;
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      handlers.onNotification?.(event.notification);
    }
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
    es.addEventListener('notification', (e) => handleEvent('notification', (e as MessageEvent).data));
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