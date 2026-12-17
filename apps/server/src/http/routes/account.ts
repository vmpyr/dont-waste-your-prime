import type { Hono } from 'hono';
import { deleteAccount as deleteAccountEp } from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { requestDeletion } from '../../services/account/accountService.ts';
import { registerEndpoint } from '../registerEndpoint.ts';

export function registerAccount(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, deleteAccountEp, async (ctx, _c, input) => {
    await requestDeletion(ctx, input.body.email, deps.backend);
    return { ok: true as const };
  });
}
