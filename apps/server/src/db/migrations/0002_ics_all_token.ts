import type { Kysely } from 'kysely';
import type { Database } from '../schema.ts';

/**
 * ICS "all feeds" token: indexed unique column on `users` (mirror of the
 * legacy `settings.icsAllToken`), backfilled from the settings JSON so the
 * public feed lookup stops scanning every user's settings row.
 */
export const m0002 = {
  up: async (db: Kysely<Database>): Promise<void> => {
    await db.schema.alterTable('users').addColumn('ics_all_token', 'text').execute();
    await db.schema
      .createIndex('users_ics_all_token_idx')
      .on('users')
      .column('ics_all_token')
      .unique()
      .execute();

    const rows = await db.selectFrom('user_settings').select(['user_id', 'data']).execute();
    const seen = new Set<string>();
    for (const row of rows) {
      let token: string | null = null;
      try {
        const data = JSON.parse(row.data) as { icsAllToken?: unknown };
        token =
          typeof data.icsAllToken === 'string' && data.icsAllToken !== '' ? data.icsAllToken : null;
      } catch {
        /* unparseable row — leave the column null */
      }
      if (token == null || seen.has(token)) continue;
      seen.add(token);
      await db
        .updateTable('users')
        .set({ ics_all_token: token })
        .where('id', '=', row.user_id)
        .execute();
    }
  },
  down: async (db: Kysely<Database>): Promise<void> => {
    await db.schema.dropIndex('users_ics_all_token_idx').ifExists().execute();
    await db.schema.alterTable('users').dropColumn('ics_all_token').execute();
  },
};
