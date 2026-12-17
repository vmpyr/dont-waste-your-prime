import { z } from 'zod';
import { defineEndpoint, OkResponseSchema } from '../endpoint.ts';
import { baseVersionField } from './shared.ts';
import { AdminUserDTOSchema } from '../dto/user.ts';
import { AdminInstanceDTOSchema } from '../dto/instance.ts';
import { InviteDTOSchema } from '../dto/notification.ts';
import { EpochMsSchema, IdSchema } from '../primitives.ts';
import { RegistrationModeSchema, RoleSchema, UserStatusSchema } from '../enums.ts';

export const listUsers = defineEndpoint({
  method: 'GET',
  path: '/admin/users',
  response: z.array(AdminUserDTOSchema),
  scope: 'admin',
});

export const patchUser = defineEndpoint({
  method: 'PATCH',
  path: '/admin/users/:id',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField, status: UserStatusSchema.optional(), role: RoleSchema.optional() }),
  response: AdminUserDTOSchema,
  scope: 'admin',
});

export const deleteUser = defineEndpoint({
  method: 'DELETE',
  path: '/admin/users/:id',
  params: z.object({ id: IdSchema }),
  response: OkResponseSchema,
  scope: 'admin',
  description: '409 if deleting the last active admin.',
});

export const restoreUser = defineEndpoint({
  method: 'POST',
  path: '/admin/users/:id/restore',
  params: z.object({ id: IdSchema }),
  response: AdminUserDTOSchema,
  scope: 'admin',
  description: 'Cancels a pending-deletion request.',
});

export const createResetLink = defineEndpoint({
  method: 'POST',
  path: '/admin/users/:id/reset-link',
  params: z.object({ id: IdSchema }),
  response: z.object({ url: z.string(), expiresAt: EpochMsSchema }),
  scope: 'admin',
  sensitive: true,
});

export const listInvites = defineEndpoint({
  method: 'GET',
  path: '/admin/invites',
  response: z.array(InviteDTOSchema),
  scope: 'admin',
});

export const createInvite = defineEndpoint({
  method: 'POST',
  path: '/admin/invites',
  body: z.object({ ...baseVersionField, expiresIn: z.enum(['24h', '7d', 'never']) }),
  response: z.object({ url: z.string() }),
  scope: 'admin',
  sensitive: true,
});

export const deleteInvite = defineEndpoint({
  method: 'DELETE',
  path: '/admin/invites/:id',
  params: z.object({ id: IdSchema }),
  response: OkResponseSchema,
  scope: 'admin',
});

export const getInstanceAdmin = defineEndpoint({
  method: 'GET',
  path: '/admin/instance',
  response: AdminInstanceDTOSchema,
  scope: 'admin',
});

export const patchInstanceAdmin = defineEndpoint({
  method: 'PATCH',
  path: '/admin/instance',
  body: z.object({ ...baseVersionField, registrationMode: RegistrationModeSchema.optional(), name: z.string().min(1).optional() }),
  response: AdminInstanceDTOSchema,
  scope: 'admin',
});
