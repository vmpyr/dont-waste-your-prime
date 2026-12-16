import { Hono, type Context, type Next } from 'hono';
import { fileURLToPath } from 'node:url';
import { buildOpenApi, allEndpoints } from '@prime/contracts';
import { VERSION } from '../config.ts';
import type { Deps } from '../services/context.ts';
import { requestId } from './middleware/requestId.ts';
import { requestLogger } from './middleware/logger.ts';
import { securityHeaders } from './middleware/security.ts';
import { errorResponse } from './middleware/error.ts';
import { routeModules } from './routes/index.ts';
import { registerIcsPublic } from './routes/ics.ts';
import { mountStatic } from './static.ts';

/**
 * Build the full Hono app: request/logger/security middlewares, health + openapi,
 * the `/api/v1` REST+SSE surface (via the route registry), then the SPA last.
 */
export function createApp(deps: Deps): Hono {
  const app = new Hono();

  app.use(requestId);
  app.use(requestLogger(deps.logger));
  app.use(securityHeaders);
  app.use(async (c: Context, next: Next) => {
    c.set('trustProxy', deps.config.trustProxy);
    await next();
  });

  app.get('/healthz', (c) => c.json({ ok: true, version: VERSION, db: deps.backend }));

  const api = new Hono();
  api.get('/openapi.json', (c) => c.json(buildOpenApi(allEndpoints, { version: VERSION })));
  for (const register of routeModules) {
    register(api, deps);
  }
  // JSON 404 for unknown /api paths.
  api.notFound(() => {
    const body = { error: { code: 'not_found' as const, message: 'Not found' } };
    return new Response(JSON.stringify(body), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  app.onError((err, c) => errorResponse(c, err, deps.logger));
  app.route('/api/v1', api);

  // Public ICS capability feed, outside /api/v1.
  registerIcsPublic(app, deps);

  const webDist =
    process.env.PRIME_WEB_DIST ?? fileURLToPath(new URL('../../web/dist', import.meta.url));
  mountStatic(app, webDist);

  return app;
}