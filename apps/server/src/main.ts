import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { fileURLToPath } from 'node:url';
import { loadConfig, VERSION } from './config.ts';
import { mountStatic } from './http/static.ts';

export function createApp(): Hono {
  const app = new Hono();

  app.get('/healthz', (c) => c.json({ ok: true, version: VERSION, db: 'unknown' }));

  const webDist =
    process.env.PRIME_WEB_DIST ?? fileURLToPath(new URL('../../web/dist', import.meta.url));
  mountStatic(app, webDist);

  return app;
}

export async function main(): Promise<void> {
  const config = loadConfig();
  const app = createApp();
  await serve({ fetch: app.fetch, port: config.PRIME_PORT });
}

// Entry guard: this module is also bundled into dist/cli.js, so match argv[1]
// basename instead of import.meta.main (which is true for every bundle).
const entry = process.argv[1]?.split(/[\\/]/).pop() ?? '';
if (entry === 'main.ts' || entry === 'main.js') {
  void main();
}
