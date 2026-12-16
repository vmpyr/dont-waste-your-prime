import type { SseEvent } from '@prime/contracts';

/** A connected SSE stream: enqueue one `event:` frame. */
export interface Subscriber {
  send(event: SseEvent): void;
}

/**
 * In-memory per-user pub/sub backing the SSE endpoint. Subscribers
 * are individual HTTP streams keyed by userId; removed on disconnect.
 */
export interface EventBus {
  subscribe(userId: string, sub: Subscriber): () => void;
  publish(userId: string, event: SseEvent): void;
}

export function createEventBus(): EventBus {
  const byUser = new Map<string, Set<Subscriber>>();
  return {
    subscribe(userId, sub) {
      const existing = byUser.get(userId);
      const set = existing ?? new Set<Subscriber>();
      set.add(sub);
      byUser.set(userId, set);
      return () => {
        const current = byUser.get(userId);
        if (!current) return;
        current.delete(sub);
        if (current.size === 0) byUser.delete(userId);
      };
    },
    publish(userId, event) {
      const set = byUser.get(userId);
      if (!set) return;
      for (const sub of set) {
        try {
          sub.send(event);
        } catch {
          /* a dead stream must not break publishing to others */
        }
      }
    },
  };
}