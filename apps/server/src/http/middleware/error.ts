import type { Context } from 'hono';
import { ApiError, type ErrorBody } from '@prime/contracts';
import type { Logger } from 'pino';

/**
 * Map any thrown value to the standard error shape. `ApiError` → its code; unknown
 * → 500 `internal` (logged with the request id). Never leaks stack traces.
 */
export function errorResponse(c: Context, err: unknown, logger: Logger): Response {
  const reqId = c.get('requestId') as string | undefined;
  if (err instanceof ApiError) {
    const body: ErrorBody = { error: { code: err.code, message: err.message } };
    if (err.details !== undefined) body.error.details = err.details;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const retryAfter = (err.details as { retryAfter?: number } | undefined)?.retryAfter;
    if (err.code === 'rate_limited' && retryAfter != null) {
      headers['Retry-After'] = String(retryAfter);
    }
    return new Response(JSON.stringify(body), { status: err.status, headers });
  }
  logger.error({ err, requestId: reqId }, 'unhandled error');
  const body: ErrorBody = { error: { code: 'internal', message: 'Internal server error' } };
  return new Response(JSON.stringify(body), {
    status: 500,
    headers: { 'Content-Type': 'application/json' },
  });
}