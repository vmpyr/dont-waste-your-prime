import type { Kysely } from 'kysely';
import type { Database } from '../../db/schema.ts';

export interface IdempotencyRecord {
  status: number;
  response: string;
}

/**
 * System stores the HTTP layer needs that systemRepos doesn't expose:
 * idempotency replay against `applied_mutations` and sliding session expiry.
 * (Lives here because the lint allows direct Kysely only in repos/db/admin.)
 */
export function systemStore(db: Kysely<Database>) {
  return {
    idempotency: {
      async get(userId: string, mutationId: string): Promise<IdempotencyRecord | null> {
        const r = await db
          .selectFrom('applied_mutations')
          .select(['status', 'response'])
          .where('user_id', '=', userId)
          .where('mutation_id', '=', mutationId)
          .executeTakeFirst();
        return r ? { status: r.status, response: r.response } : null;
      },
      async put(
        userId: string,
        mutationId: string,
        status: number,
        response: string,
        appliedAt: number,
      ): Promise<void> {
        await db
          .insertInto('applied_mutations')
          .values({ user_id: userId, mutation_id: mutationId, applied_at: appliedAt, status, response })
          .onConflict((oc) => oc.columns(['user_id', 'mutation_id']).doNothing())
          .execute();
      },
    },
    session: {
      async extendExpiry(id: string, expiresAt: number): Promise<void> {
        await db
          .updateTable('sessions')
          .set({ expires_at: expiresAt })
          .where('id', '=', id)
          .execute();
      },
    },
  };
}

export type SystemStore = ReturnType<typeof systemStore>;