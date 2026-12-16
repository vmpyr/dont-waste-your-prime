import type { Context } from 'hono';
import { getConnInfo } from '@hono/node-server/conninfo';

/**
 * Request IP for auth throttling keys. Honors `X-Forwarded-For` only when the
 * server is behind a trusted proxy (PRIME_TRUST_PROXY).
 */
export function clientIp(c: Context): string {
  const trustProxy = c.get('trustProxy') === true;
  if (trustProxy) {
    const fwd = c.req.header('x-forwarded-for');
    const first = fwd?.split(',')[0]?.trim();
    if (first) return first;
  }
  try {
    const info = getConnInfo(c);
    return info.remote?.address ?? 'unknown';
  } catch {
    // No real socket (e.g. `app.request()` tests) — fall back to a stable key.
    return 'unknown';
  }
}