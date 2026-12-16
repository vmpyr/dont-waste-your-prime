import { serve, type ServerType } from '@hono/node-server';
import { loadConfig } from './config.ts';
import { clockFromConfig } from './clock.ts';
import { createLogger } from './logger.ts';
import { createDb } from './db/dialect.ts';
import { migrateToLatest } from './db/migrate.ts';
import { ensureSecretKey } from './crypto/secret.ts';
import { createEventBus } from './events/bus.ts';
import type { Deps } from './services/context.ts';
import { createApp } from './http/app.ts';

export async function main(): Promise<void> {
  // Boot order: config → db → migrate → secret → app → scheduler → listen.
  const config = loadConfig();
  const logger = createLogger(config);
  const clock = clockFromConfig(config);
  const handle = createDb(config.databaseUrl);
  await migrateToLatest(handle.db);
  const keys = ensureSecretKey(config);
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

  // Scheduler is created by its owning module; start it lazily if present. Variable specifier
  // so tsc doesn't error while the module is still absent; it gets made
  // a literal path once the file exists so esbuild bundles it.
  const schedulerPath = './jobs/scheduler.ts';
  try {
    const mod = await import(schedulerPath);
    if (typeof mod.startScheduler === 'function') {
      await mod.startScheduler(deps);
    }
  } catch {
    // jobs/scheduler.ts not created yet — that's fine at this milestone.
  }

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