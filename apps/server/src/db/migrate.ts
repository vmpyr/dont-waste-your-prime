import { Migrator, type Migration } from 'kysely/migration';
import type { Kysely } from 'kysely';
import type { Database } from './schema.ts';
import { m0001 } from './migrations/0001_initial.ts';

// Static import map so migrations survive the esbuild bundle.
const migrations: Record<string, Migration> = {
  '0001_initial': m0001,
};

export interface MigrateOptions {
  /** Postgres schema for the migrator's internal tables (test isolation). */
  migrationTableSchema?: string;
}

export async function migrateToLatest(
  db: Kysely<Database>,
  options: MigrateOptions = {},
): Promise<void> {
  const migrator = new Migrator({
    db,
    provider: {
      getMigrations: async () => migrations,
    },
    migrationTableSchema: options.migrationTableSchema,
  });
  const { error, results } = await migrator.migrateToLatest();
  if (error) throw error;
  if (!results) return;
  for (const r of results) {
    if (r.status === 'Error') throw new Error(`migration ${r.migrationName} failed`);
  }
}