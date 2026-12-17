import { serve, type ServerType } from '@hono/node-server';
import { loadConfig } from './config.ts';
import { clockFromConfig } from './clock.ts';
import { createLogger } from './logger.ts';
import { createDb } from './db/dialect.ts';
import { migrateToLatest } from './db/migrate.ts';
import { createEventBus } from './events/bus.ts';
import type { Deps } from './services/context.ts';
import { createApp } from './http/app.ts';
import { checkSecretFingerprint, ensureSecretKey } from './crypto/secret.ts';
import { setRowParseLogger } from './repos/mappers.ts';

export async function main(): Promise<void> {
  // Boot order: config → db → migrate → secret → fingerprint → app → scheduler → listen.
  const config = loadConfig();
  const logger = createLogger(config);
  setRowParseLogger(logger);
  const clock = clockFromConfig(config);
  const handle = createDb(config.databaseUrl);
  await migrateToLatest(handle.db);
  const keys = ensureSecretKey(config, logger);
  await checkSecretFingerprint(handle.db, keys, logger);
  const bus = createEventBus();
  const deps: Deps = {
    config,
    db: handle.db,
    backend: handle.backend,
    location: handle.location,
    clock,
    logger,
    bus,
    keys,
  };

  // Wire cross-service hooks + jobs, then start the scheduler. The deps call
  // (not a no-op even when the route registry wired without deps at import
  // time) pre-warms VAPID keys before we start listening.
  const { wireHooks } = await import('./services/hooks/wire.ts');
  await wireHooks(deps);
  const { startScheduler } = await import('./jobs/scheduler.ts');
  await startScheduler(deps);

  const app = createApp(deps);
  const server: ServerType = serve({ fetch: app.fetch, port: config.port });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'shutting down');
    server.close();
    await handle.close();
    process.exit(0);
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));

  logger.info({ port: config.port }, 'prime server listening');
}

const entry = process.argv[1]?.split(/[\\/]/).pop() ?? '';
if (entry === 'main.ts' || entry === 'main.js') {
  void main();
}
