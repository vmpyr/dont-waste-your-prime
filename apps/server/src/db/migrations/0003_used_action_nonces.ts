import type { Kysely } from 'kysely';
import type { Database } from '../schema.ts';

/** Single-use notify action tokens: claimed by primary key, purged on expiry. */
export const m0003 = {
  up: async (db: Kysely<Database>): Promise<void> => {
    await db.schema
      .createTable('used_action_nonces')
      .addColumn('nonce', 'text', (c) => c.primaryKey())
      .addColumn('expires_at', 'bigint', (c) => c.notNull())
      .execute();
    await db.schema
      .createIndex('used_action_nonces_expires_idx')
      .on('used_action_nonces')
      .column('expires_at')
      .execute();
  },
  down: async (db: Kysely<Database>): Promise<void> => {
    await db.schema.dropTable('used_action_nonces').execute();
  },
};
