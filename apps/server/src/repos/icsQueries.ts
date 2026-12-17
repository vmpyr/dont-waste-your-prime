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
 * Public-feed token resolution: a space `ics_token` or the user's indexed
 * `ics_all_token` column. Unscoped — the feed URL is the secret, not auth.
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
      const userId: string | null = space?.user_id ?? null;
      const spaceId: string | null = space?.id ?? null;
      if (!userId) {
        const user = await db
          .selectFrom('users')
          .select(['id', 'email', 'name', 'status'])
          .where('ics_all_token', '=', token)
          .executeTakeFirst();
        if (!user) return null;
        return {
          userId: user.id,
          spaceId: null,
          email: user.email,
          name: user.name,
          status: user.status,
        };
      }
      const user = await db
        .selectFrom('users')
        .select(['id', 'email', 'name', 'status'])
        .where('id', '=', userId)
        .executeTakeFirst();
      if (!user) return null;
      return {
        userId: user.id,
        spaceId,
        email: user.email,
        name: user.name,
        status: user.status,
      };
    },
  };
}
