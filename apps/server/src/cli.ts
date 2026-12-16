import { Command } from 'commander';
import { loadConfig } from './config.ts';
import { clockFromConfig } from './clock.ts';
import { createLogger } from './logger.ts';
import { createDb } from './db/dialect.ts';
import { migrateToLatest } from './db/migrate.ts';
import { ensureSecretKey } from './crypto/secret.ts';
import { createEventBus } from './events/bus.ts';
import { systemRepos } from './repos/index.ts';
import { createResetLink } from './services/admin/adminService.ts';
import type { Deps } from './services/context.ts';
import { main } from './main.ts';

async function cliDeps(): Promise<{ deps: Deps; close: () => Promise<void> }> {
  const config = loadConfig();
  const logger = createLogger(config);
  const clock = clockFromConfig(config);
  const handle = createDb(config.databaseUrl);
  await migrateToLatest(handle.db);
  const keys = ensureSecretKey(config);
  const bus = createEventBus();
  return {
    deps: {
      config,
      db: handle.db,
      backend: handle.backend,
      location: handle.location,
      clock,
      logger,
      bus,
      keys,
    },
    close: () => handle.close(),
  };
}

const program = new Command();

program.name('prime').description("Don't Waste Your Prime server").version('0.0.0');

program
  .command('serve')
  .description('Start the HTTP server (runs migrations first)')
  .action(() => {
    void main();
  });

program
  .command('migrate')
  .description('Run database migrations, then exit')
  .action(async () => {
    const { close } = await cliDeps();
    await close();
  });

const admin = program.command('admin').description('Admin maintenance');

admin
  .command('reset-password')
  .requiredOption('--email <email>')
  .description('Print a one-time password reset URL (24h) for a user')
  .action(async (opts: { email: string }) => {
    const { deps } = await cliDeps();
    const user = await systemRepos(deps.db).users.findByEmail(opts.email);
    if (!user) {
      console.error(`No user with email ${opts.email}`);
      process.exitCode = 1;
      return;
    }
    const { url } = await createResetLink(deps, user.id);
    console.log(url);
  });

admin
  .command('list')
  .description('List users (id, email, role, status)')
  .action(async () => {
    const { deps } = await cliDeps();
    const users = await systemRepos(deps.db).users.list();
    for (const u of users) {
      console.log(`${u.id}\t${u.email}\t${u.role}\t${u.status}`);
    }
  });

admin
  .command('promote')
  .requiredOption('--email <email>')
  .description('Promote a user to admin')
  .action(async (opts: { email: string }) => {
    const { deps } = await cliDeps();
    const user = await systemRepos(deps.db).users.findByEmail(opts.email);
    if (!user) {
      console.error(`No user with email ${opts.email}`);
      process.exitCode = 1;
      return;
    }
    await systemRepos(deps.db).users.update(user.id, { role: 'admin' });
    console.log(`Promoted ${opts.email}`);
  });

const dev = program.command('dev').description('Developer tooling (NODE_ENV != production)');

dev
  .command('seed')
  .option('--sample', 'Seed the sample dataset')
  .option('--now <iso>', 'Freeze the clock at an ISO instant')
  .description('Seed sample data')
  .action(async (opts: { sample?: boolean; now?: string }) => {
    if (process.env.NODE_ENV === 'production') {
      console.error('dev seed is only available outside production');
      process.exitCode = 1;
      return;
    }
    if (!opts.sample) {
      console.error('Usage: prime dev seed --sample [--now <iso>]');
      process.exitCode = 1;
      return;
    }
    const { deps, close } = await cliDeps();
    try {
      // Variable specifier: the seed module is provided later; error cleanly until then.
      const seedPath = './seed/index.ts';
      const mod = await import(seedPath);
      if (typeof mod.runSampleSeed !== 'function') {
        throw new Error('seed module has no runSampleSeed export');
      }
      await mod.runSampleSeed(deps, { now: opts.now });
    } catch (err) {
      console.error('Sample seed not implemented yet:', (err as Error).message);
      process.exitCode = 1;
    } finally {
      await close();
    }
  });

program.parse(process.argv);