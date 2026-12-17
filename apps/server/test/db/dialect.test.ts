import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, existsSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDb } from '../../src/db/dialect.ts';
import { sql } from 'kysely';

let dir = '';

afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = '';
});

describe('sqlite file permissions', () => {
  it('creates the db, -wal and -shm with 0600', async () => {
    dir = mkdtempSync(join(tmpdir(), 'prime-dialect-'));
    const loc = join(dir, 'prime.db');
    const handle = createDb(`sqlite:${loc}`);
    try {
      // A write forces the sidecar files to appear.
      await sql`PRAGMA user_version = 7;`.execute(handle.db);
      await sql`PRAGMA wal_checkpoint(PASSIVE);`.execute(handle.db);
    } finally {
      await handle.close();
    }
    for (const p of [loc, `${loc}-wal`, `${loc}-shm`]) {
      if (existsSync(p)) {
        expect((statSync(p).mode & 0o777).toString(8)).toBe('600');
      }
    }
    expect((statSync(dir).mode & 0o777).toString(8)).toBe('700');
  });
});
