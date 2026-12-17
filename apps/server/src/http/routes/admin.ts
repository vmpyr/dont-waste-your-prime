import type { Hono } from 'hono';
import {
  listUsers as listUsersEp,
  patchUser as patchUserEp,
  deleteUser as deleteUserEp,
  restoreUser as restoreUserEp,
  createResetLink as createResetLinkEp,
  listInvites as listInvitesEp,
  createInvite as createInviteEp,
  deleteInvite as deleteInviteEp,
  getInstanceAdmin as getInstanceAdminEp,
  patchInstanceAdmin as patchInstanceAdminEp,
} from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { registerEndpoint } from '../registerEndpoint.ts';
import * as admin from '../../services/admin/adminService.ts';

export function registerAdmin(api: Hono, deps: Deps): void {
  // Boot cleanup: drop legacy plaintext invite tokens from instance_kv.
  admin.purgeInviteTokenKv(deps).catch((err: unknown) => {
    deps.logger.error({ err }, 'invite token kv cleanup failed');
  });

  registerEndpoint(api, deps, listUsersEp, async () => admin.listUsers(deps));

  registerEndpoint(api, deps, patchUserEp, async (_ctx, _c, input) =>
    admin.patchUser(deps, input.params.id, input.body),
  );

  registerEndpoint(api, deps, deleteUserEp, async (_ctx, _c, input) => {
    await admin.deleteUser(deps, input.params.id);
    return { ok: true as const };
  });

  registerEndpoint(api, deps, restoreUserEp, async (_ctx, _c, input) =>
    admin.restoreUser(deps, input.params.id),
  );

  registerEndpoint(api, deps, createResetLinkEp, async (_ctx, _c, input) =>
    admin.createResetLink(deps, input.params.id),
  );

  registerEndpoint(api, deps, listInvitesEp, async () => admin.listInvites(deps));

  registerEndpoint(api, deps, createInviteEp, async (ctx, _c, input) =>
    admin.createInvite(deps, input.body.expiresIn, ctx.userId),
  );

  registerEndpoint(api, deps, deleteInviteEp, async (_ctx, _c, input) => {
    await admin.deleteInvite(deps, input.params.id);
    return { ok: true as const };
  });

  registerEndpoint(api, deps, getInstanceAdminEp, async () =>
    admin.getInstanceAdmin(deps, deps.backend, deps.location),
  );

  registerEndpoint(api, deps, patchInstanceAdminEp, async (_ctx, _c, input) =>
    admin.patchInstanceAdmin(deps, deps.backend, deps.location, input.body),
  );
}