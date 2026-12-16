import type { Context, Next } from 'hono';
import type { Logger } from 'pino';

/** Log one line per request with the request id and method/path. */
export function requestLogger(logger: Logger) {
  return async (c: Context, next: Next): Promise<void> => {
    const started = Date.now();
    await next();
    const dur = Date.now() - started;
    const reqId = c.get('requestId') as string | undefined;
    logger.info(
      {
        requestId: reqId,
        method: c.req.method,
        path: c.req.path,
        status: c.res.status,
        durationMs: dur,
      },
      'request',
    );
  };
}