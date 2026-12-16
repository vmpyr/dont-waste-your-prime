import type { SseEvent } from '@prime/contracts';

/** Serialize a typed event into one SSE frame: `event: <type>\ndata: <json>\n\n`. */
export function encodeEvent(event: SseEvent): string {
  const { type, ...data } = event;
  const line = `data: ${JSON.stringify(data)}\n\n`;
  return `event: ${type}\n${line}`;
}

/** Heartbeat comment so proxies keep the stream alive. */
export function encodeHeartbeat(): string {
  return `: ping\n\n`;
}