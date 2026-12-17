import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { ApiError, type ErrorBody } from '@prime/contracts';
import type { Logger } from 'pino';

/**
 * Map any thrown value to the standard error shape. `ApiError` → its code;
 * database constraint violations (client-generated primary keys, cross-tenant
 * FK inserts) → a generic 409 so "exists for me" and "exists for someone else"
 * look identical; anything else → 500 `internal` (logged with the request id).
 * Responses go through `c.json` so the security/request-id headers set by the
 * middleware chain are merged in (raw `new Response` would drop them).
 */
export function errorResponse(c: Context, err: unknown, logger: Logger): Response {
  const reqId = c.get('requestId') as string | undefined;
  if (err instanceof ApiError) {
    const body: ErrorBody = { error: { code: err.code, message: err.message } };
    if (err.details !== undefined) body.error.details = err.details;
    const headers: Record<string, string> = {};
    const retryAfter = (err.details as { retryAfter?: number } | undefined)?.retryAfter;
    if (err.code === 'rate_limited' && retryAfter != null) {
      headers['Retry-After'] = String(retryAfter);
    }
    return c.json(body, err.status as ContentfulStatusCode, headers);
  }
  if (isConstraintViolation(err)) {
    const body: ErrorBody = { error: { code: 'conflict', message: 'A record with this id already exists' } };
    return c.json(body, { status: 409 });
  }
  logger.error({ err, requestId: reqId }, 'unhandled error');
  const body: ErrorBody = { error: { code: 'internal', message: 'Internal server error' } };
  return c.json(body, { status: 500 });
}

/** better-sqlite3 (`SQLITE_CONSTRAINT_*`) and pg (`23505`/`23503`) constraint errors. */
function isConstraintViolation(err: unknown): boolean {
  if (typeof err !== 'object' || err == null) return false;
  const code = (err as { code?: unknown }).code;
  if (typeof code !== 'string') return false;
  return (
    code === 'SQLITE_CONSTRAINT' ||
    code.startsWith('SQLITE_CONSTRAINT_') ||
    code === '23505' || // unique_violation
    code === '23503' // foreign_key_violation
  );
}
