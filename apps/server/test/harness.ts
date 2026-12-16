import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { Kysely, PostgresDialect, SqliteDialect } from 'kysely';
import pg from 'pg';
import type { Database } from '../src/db/schema.ts';
import { migrateToLatest } from '../src/db/migrate.ts';

export type TestBackend = 'sqlite' | 'postgres';

export interface TestDb {
  db: Kysely<Database>;
  backend: TestBackend;
  /** sqlite file path / pg schema name. */
  location: string;
  close(): Promise<void>;
}

/**
 * Test database. `DB=postgres` (set by `test:pg`) ⇒ a unique schema on
 * `PRIME_TEST_PG_URL`; otherwise a fresh temp SQLite file. Runs migrations.
 */
export async function createTestDb(): Promise<TestDb> {
  if (process.env.DB === 'postgres') return createPostgresTestDb();
  return createSqliteTestDb();
}

async function createSqliteTestDb(): Promise<TestDb> {
  const dir = mkdtempSync(join(tmpdir(), 'prime-test-'));
  const file = join(dir, 'test.db');
  const sqlite = new BetterSqlite3(file);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('synchronous = NORMAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');
  const db = new Kysely<Database>({ dialect: new SqliteDialect({ database: sqlite }) });
  await migrateToLatest(db);
  return {
    db,
    backend: 'sqlite',
    location: file,
    close: async () => {
      await db.destroy();
      sqlite.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

async function createPostgresTestDb(): Promise<TestDb> {
  const url = process.env.PRIME_TEST_PG_URL;
  if (!url) throw new Error('PRIME_TEST_PG_URL not set — run with `test:pg` after pg-start');
  const schema = `test_${Math.random().toString(36).slice(2, 10)}`;
  pg.types.setTypeParser(20, Number);
  // `options` sets search_path on every pooled connection so all DDL (incl. the
  // migrator's internal tables) lands in this test's unique schema.
  const pool = new pg.Pool({ connectionString: url, max: 1, options: `-c search_path=${schema}` });
  await pool.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
  const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
  await migrateToLatest(db, { migrationTableSchema: schema });
  return {
    db,
    backend: 'postgres',
    location: schema,
    close: async () => {
      // db.destroy() also ends the provided pool, so drop the schema first.
      await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await db.destroy();
    },
  };
}