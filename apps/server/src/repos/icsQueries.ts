import type { Kysely } from 'kysely';
import type { Database } from '../db/schema.ts';

export interface IcsFeedIdentity {
  userId: string;
  spaceId: string | null;
  email: string;
  name: string;
  status: string;
}

/**
 * Public-feed token resolution: a space `ics_token` or the user's
 * `settings.icsAllToken`. Unscoped — the feed URL is the secret, not auth.
 */
export function icsFeedQueries(db: Kysely<Database>) {
  return {
    async resolveFeedToken(token: string): Promise<IcsFeedIdentity | null> {
      const space = await db
        .selectFrom('spaces')
        .select(['user_id', 'id'])
        .where('ics_token', '=', token)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      let userId: string | null = space?.user_id ?? null;
      if (!userId) {
        const settings = await db.selectFrom('user_settings').select(['user_id', 'data']).execute();
        for (const row of settings) {
          const data = JSON.parse(row.data) as { icsAllToken?: string | null };
          if (data.icsAllToken === token) {
            userId = row.user_id;
            break;
          }
        }
      }
      if (!userId) return null;
      const user = await db
        .selectFrom('users')
        .select(['id', 'email', 'name', 'status'])
        .where('id', '=', userId)
        .executeTakeFirst();
      if (!user) return null;
      return {
        userId: user.id,
        spaceId: space?.id ?? null,
        email: user.email,
        name: user.name,
        status: user.status,
      };
    },
  };
}
