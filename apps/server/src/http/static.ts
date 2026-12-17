import { serveStatic } from '@hono/node-server/serve-static';
import type { Hono } from 'hono';

const IMMUTABLE = 'public, max-age=31536000, immutable';
const NO_CACHE = 'no-cache';

function cacheControlFor(filePath: string): string {
  const name = filePath.split('/').pop() ?? '';
  if (name === 'index.html' || name === 'sw.js' || name === 'manifest.webmanifest') {
    return NO_CACHE;
  }
  // vite puts every content-hashed asset under dist/assets/
  if (filePath.includes('/assets/')) {
    return IMMUTABLE;
  }
  return NO_CACHE;
}

export function mountStatic(app: Hono, webDist: string): void {
  app.use(
    '*',
    serveStatic({
      root: webDist,
      index: 'index.html',
      onFound: (path, c) => c.header('Cache-Control', cacheControlFor(path)),
    }),
  );
  // SPA fallback: unknown paths get index.html. /api/* stays JSON — a typoed
  // endpoint must never look like a successful HTML page.
  app.notFound(async (c) => {
    if (c.req.path.startsWith('/api/')) {
      return c.json({ error: { code: 'not_found', message: 'Not found' } }, 404);
    }
    const res = await serveStatic({ root: webDist, path: 'index.html' })(c, () =>
      Promise.resolve(),
    );
    return res ?? new Response('Not Found', { status: 404 });
  });
}
