import type { SseEvent } from '@prime/contracts';

/**
 * Serialize a typed event into one SSE frame: `event: <type>\ndata: <json>\n\n`.
 * The data payload carries the full event including `type`, so clients can
 * validate it with the contract schemas (`SseEventSchema`) instead of only
 * relying on the frame's `event:` hint.
 */
export function encodeEvent(event: SseEvent): string {
  const line = `data: ${JSON.stringify(event)}\n\n`;
  return `event: ${event.type}\n${line}`;
}

/** Heartbeat comment so proxies keep the stream alive. */
export function encodeHeartbeat(): string {
  return `: ping\n\n`;
}
