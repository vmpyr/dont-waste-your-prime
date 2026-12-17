import type { Context, Next } from 'hono';

/**
 * Security headers. HSTS is only worthwhile (and only valid) over TLS, so it
 * is added when the configured public URL is https.
 */
export function buildSecurityHeaders(publicUrl: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; worker-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
    'Referrer-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  };
  if (publicUrl.startsWith('https')) {
    headers['Strict-Transport-Security'] = 'max-age=31536000';
  }
  return headers;
}

/**
 * Apply the security headers to every response. Hono merges `c.header()` into
 * `c.json`/`c.text` responses, but raw `Response`s (SSE, exports, ICS, errors)
 * bypass that merge — patch `c.res` directly after `next()` so every response
 * exits with the full header set (plus the request id for log correlation).
 */
export function securityHeaders(publicUrl: string) {
  const SECURITY_HEADERS = buildSecurityHeaders(publicUrl);
  return async (c: Context, next: Next): Promise<void> => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      c.header(name, value);
    }
    if (c.req.path.startsWith('/api/v1')) {
      // Private data must never be cached by browsers or shared proxies.
      c.header('Cache-Control', 'no-store');
    }
    await next();
    const res = c.res;
    if (res) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
        res.headers.set(name, value);
      }
      if (c.req.path.startsWith('/api/v1')) {
        // Raw responses (SSE stream, exports) skip Hono's header merge.
        res.headers.set('Cache-Control', 'no-store');
      }
      const reqId = c.get('requestId') as string | undefined;
      if (reqId) res.headers.set('X-Request-Id', reqId);
    }
  };
}
