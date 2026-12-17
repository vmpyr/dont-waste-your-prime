import { Kysely, PostgresDialect, SqliteDialect } from 'kysely';
import BetterSqlite3 from 'better-sqlite3';
import pg from 'pg';
import { chmodSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Database } from './schema.ts';

export type Backend = 'sqlite' | 'postgres';

export interface DbHandle {
  db: Kysely<Database>;
  backend: Backend;
  /** sqlite file path (or ':memory:') / pg host+db (no credentials). */
  location: string;
  close(): Promise<void>;
}

export function createDb(url: string): DbHandle {
  if (url.startsWith('sqlite:') || url.startsWith('file:')) return createSqlite(url);
  if (url.startsWith('postgres:') || url.startsWith('postgresql:')) return createPostgres(url);
  throw new Error(`unsupported database URL scheme: ${url}`);
}

function createSqlite(url: string): DbHandle {
  let loc = url.replace(/^sqlite:/, '').replace(/^file:/, '');
  // `sqlite::memory:` or bare `sqlite:` ⇒ in-memory database.
  if (loc === '' || loc === ':memory:') loc = ':memory:';
  if (loc !== ':memory:') {
    // Data dir + db file must be private: 0700 dir, 0600 db, -wal and -shm.
    mkdirSync(dirname(loc), { recursive: true, mode: 0o700 });
    const prev = process.umask(0o077);
    try {
      const db = new BetterSqlite3(loc);
      db.pragma('journal_mode = WAL');
      db.pragma('synchronous = NORMAL');
      db.pragma('foreign_keys = ON');
      db.pragma('busy_timeout = 5000');
      for (const p of [loc, `${loc}-wal`, `${loc}-shm`]) {
        if (existsSync(p)) chmodSync(p, 0o600);
      }
      const kysely = new Kysely<Database>({ dialect: new SqliteDialect({ database: db }) });
      return {
        db: kysely,
        backend: 'sqlite',
        location: loc,
        close: async () => {
          await kysely.destroy();
          db.close();
        },
      };
    } finally {
      process.umask(prev);
    }
  }
  const db = new BetterSqlite3(loc);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  const kysely = new Kysely<Database>({ dialect: new SqliteDialect({ database: db }) });
  return {
    db: kysely,
    backend: 'sqlite',
    location: loc,
    close: async () => {
      await kysely.destroy();
      db.close();
    },
  };
}

function createPostgres(url: string): DbHandle {
  // int8 → number so instants come back as JS numbers, not strings.
  pg.types.setTypeParser(20, (v) => Number(v));
  const pool = new pg.Pool({ connectionString: url });
  const kysely = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
  return {
    db: kysely,
    backend: 'postgres',
    location: describePgLocation(url),
    close: async () => {
      await kysely.destroy();
      await pool.end();
    },
  };
}

function describePgLocation(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname || 'localhost';
    const db = (u.pathname || '').replace(/^\//, '') || 'unknown';
    const port = u.port ? `:${u.port}` : '';
    return `${host}${port}/${db}`;
  } catch {
    return 'postgres';
  }
}

export function isUniqueViolation(err: unknown): boolean {
  if (err != null && typeof err === 'object') {
    const e = err as { code?: unknown; message?: unknown };
    if (e.code === '23505') return true;
    if (typeof e.message === 'string' && e.message.includes('UNIQUE constraint failed'))
      return true;
  }
  return false;
}

/** Escape LIKE wildcards so user `q` is matched literally on both databases. */
export function escapeLike(q: string): string {
  return q.replace(/[\\%_]/g, (c) => `\\${c}`);
}
