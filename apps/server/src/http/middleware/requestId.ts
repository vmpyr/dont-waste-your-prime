import type { Context, Next } from 'hono';
import { randomUUID } from 'node:crypto';

/** Attach a per-request id (echoed in `X-Request-Id`) for log correlation. */
export async function requestId(c: Context, next: Next): Promise<void> {
  const id = randomUUID();
  c.set('requestId', id);
  c.header('X-Request-Id', id);
  await next();
}