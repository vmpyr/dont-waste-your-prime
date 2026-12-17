import type { Context, Next } from 'hono';
import { bodyLimit } from 'hono/body-limit';

const MB = 1024 * 1024;

/** Larger per-route limits for the import endpoints (path includes /api/v1). */
const ROUTE_LIMITS: Array<{ prefix: string; maxSize: number }> = [
  { prefix: '/api/v1/import/ics/preview', maxSize: 5 * MB },
  { prefix: '/api/v1/import/json', maxSize: 20 * MB }, // /import/json + /import/json/preview
];

function tooLarge(c: Context): Response {
  return c.json({ error: { code: 'validation', message: 'Payload too large' } }, 413);
}

/** Global 1 MB JSON limit; import endpoints opt into larger limits. */
export function bodyLimitMiddleware() {
  const defaultLimit = bodyLimit({ maxSize: MB, onError: tooLarge });
  return async (c: Context, next: Next) => {
    const path = c.req.path;
    const route = ROUTE_LIMITS.find((r) => path === r.prefix || path.startsWith(`${r.prefix}/`));
    if (route) {
      const limit = bodyLimit({ maxSize: route.maxSize, onError: tooLarge });
      return limit(c, next);
    }
    return defaultLimit(c, next);
  };
}
