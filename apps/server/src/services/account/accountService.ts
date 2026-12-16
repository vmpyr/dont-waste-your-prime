import { ApiError } from '@prime/contracts';
import type { ServiceCtx } from '../context.ts';

/**
 * `DELETE /account {email}`: verify the email, set status=pending_deletion,
 * revoke every session + PAT. ICS tokens 404 because the feed checks the user
 * status; login is refused by the auth service.
 */
export async function requestDeletion(ctx: ServiceCtx, email: string): Promise<void> {
  const user = await ctx.sys.users.findById(ctx.userId);
  if (!user) throw new ApiError('unauthenticated', 'User not found');
  if (user.email.toLowerCase() !== email.trim().toLowerCase()) {
    throw new ApiError('validation', 'Email does not match your account');
  }
  await ctx.sys.users.update(user.id, {
    status: 'pending_deletion',
    deletionRequestedAt: ctx.clock.now(),
  });
  await ctx.sys.sessions.deleteByUser(user.id);
  const tokens = await ctx.sys.apiTokens.listByUser(user.id);
  for (const t of tokens) {
    await ctx.sys.apiTokens.revoke(t.id);
  }
}
