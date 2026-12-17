import type { Context, Next } from 'hono';
import type { Logger } from 'pino';

/**
 * Path-bearer redaction. Feed tokens (`/ics/<token>.ics`), invite and reset
 * tokens (`/api/v1/auth/(invite|reset)/<token>` + the SPA `/invite|reset` pages)
 * and secret query params (`t=`, `token=`, `key=`) never reach the log.
 */
export function redactRequestUrl(path: string, query: string): string {
  let url = query ? `${path}?${query}` : path;
  url = url.replace(/^\/ics\/[^/?.]+/, '/ics/[redacted]');
  url = url.replace(/^(\/api\/v1\/auth\/(?:invite|reset))\/[^/?]+/, '$1/[redacted]');
  url = url.replace(/^\/(invite|reset)\/[^/?]+/, '/$1/[redacted]');
  url = url.replace(/([?&])(t|token|key)=[^&#]*/g, '$1$2=[redacted]');
  return url;
}

/** Log one line per request with the request id and method/redacted url. */
export function requestLogger(logger: Logger) {
  return async (c: Context, next: Next): Promise<void> => {
    const started = Date.now();
    await next();
    const dur = Date.now() - started;
    const reqId = c.get('requestId') as string | undefined;
    const rawUrl = c.req.url;
    const query = rawUrl.includes('?') ? rawUrl.slice(rawUrl.indexOf('?') + 1) : '';
    logger.info(
      {
        requestId: reqId,
        method: c.req.method,
        path: redactRequestUrl(c.req.path, query),
        status: c.res.status,
        durationMs: dur,
      },
      'request',
    );
  };
}
