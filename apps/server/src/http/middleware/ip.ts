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
    // The trusted proxy appends the real client IP to the right; earlier
    // entries are attacker-controlled spoofing.
    const parts = fwd
      ?.split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const rightmost = parts?.at(-1);
    if (rightmost) return rightmost;
  }
  try {
    const info = getConnInfo(c);
    return info.remote?.address ?? 'unknown';
  } catch {
    // No real socket (e.g. `app.request()` tests) — fall back to a stable key.
    return 'unknown';
  }
}