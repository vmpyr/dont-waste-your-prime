import type { Hono } from 'hono';
import { ApiError } from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { resolveAuth } from '../middleware/auth.ts';
import { encodeEvent, encodeHeartbeat } from '../../events/sse.ts';

const HEARTBEAT_MS = 25_000;

/**
 * SSE stream: cookie-authenticated only, relays per-user bus
 * events (`invalidate | timer | notification`) with a 25s heartbeat comment.
 * `?clientId=` is accepted so the client can scope its own events.
 */
export function registerStream(api: Hono, deps: Deps): void {
  api.get('/stream', async (c) => {
    const auth = await resolveAuth(deps, c);
    if (!auth.principal || auth.principal.method !== 'cookie') {
      throw new ApiError('unauthenticated', 'Session cookie required');
    }
    const userId = auth.principal.userId;

    let closed = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const enc = new TextEncoder();
        const send = (s: string) => {
          if (!closed) controller.enqueue(enc.encode(s));
        };
        const unsub = deps.bus.subscribe(userId, { send: (event) => send(encodeEvent(event)) });
        const heartbeat = setInterval(() => send(encodeHeartbeat()), HEARTBEAT_MS);

        const signal = c.req.raw.signal;
        const onAbort = (): void => cleanup();
        signal?.addEventListener('abort', onAbort);

        function cleanup(): void {
          if (closed) return;
          closed = true;
          clearInterval(heartbeat);
          unsub();
          signal?.removeEventListener('abort', onAbort);
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        }
      },
      cancel() {
        closed = true;
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  });
}