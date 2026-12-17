import { ApiError } from '@prime/contracts';
import { sql } from 'kysely';
import { systemRepos } from '../../repos/index.ts';
import type { ServiceCtx } from '../context.ts';

/** Arbitrary fixed key so concurrent pg transactions serialize admin changes. */
const ADMIN_LOCK_ID = 7_242_021;

/**
 * `DELETE /account {email}`: verify the email, set status=pending_deletion,
 * revoke every session + PAT. The last active admin is blocked (409) so an
 * instance can never lose all admins. ICS tokens 404 because the feed checks
 * the user status; login is refused by the auth service.
 */
export async function requestDeletion(
  ctx: ServiceCtx,
  email: string,
  backend: 'sqlite' | 'postgres',
): Promise<void> {
  await ctx.db.transaction().execute(async (trx) => {
    const sys = systemRepos(trx);
    if (backend === 'postgres') {
      await sql`select pg_advisory_xact_lock(${ADMIN_LOCK_ID})`.execute(trx);
    }
    const user = await sys.users.findById(ctx.userId);
    if (!user) throw new ApiError('unauthenticated', 'User not found');
    if (user.email.toLowerCase() !== email.trim().toLowerCase()) {
      throw new ApiError('validation', 'Email does not match your account');
    }
    if (user.role === 'admin' && user.status === 'active' && (await sys.users.countActiveAdmins()) <= 1) {
      throw new ApiError('conflict', 'Cannot remove the last active admin');
    }
    await sys.users.update(user.id, {
      status: 'pending_deletion',
      deletionRequestedAt: ctx.clock.now(),
    });
    await sys.sessions.deleteByUser(user.id);
    await sys.apiTokens.revokeByUser(user.id);
  });
}