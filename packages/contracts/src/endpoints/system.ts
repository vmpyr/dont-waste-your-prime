import { z } from 'zod';
import { defineEndpoint, OkResponseSchema } from '../endpoint.ts';
import { baseVersionField } from './shared.ts';
import { MeResponseSchema } from '../dto/user.ts';
import { InstanceDTOSchema } from '../dto/instance.ts';
import { RegistrationModeSchema } from '../enums.ts';
import { PaletteColorSchema } from '../primitives.ts';

const password = z.string().min(10);

export const getInstance = defineEndpoint({
  method: 'GET',
  path: '/instance',
  response: InstanceDTOSchema,
  scope: 'public',
});

export const setup = defineEndpoint({
  method: 'POST',
  path: '/setup',
  body: z.object({
    ...baseVersionField,
    admin: z.object({ name: z.string().min(1), email: z.string(), password }),
    instanceName: z.string().min(1),
    registrationMode: RegistrationModeSchema,
  }),
  response: MeResponseSchema,
  scope: 'public',
  description: 'First-run admin + instance creation; 409 if already set up.',
});

export const login = defineEndpoint({
  method: 'POST',
  path: '/auth/login',
  body: z.object({ ...baseVersionField, email: z.string(), password: z.string() }),
  response: MeResponseSchema,
  scope: 'public',
});

export const logout = defineEndpoint({
  method: 'POST',
  path: '/auth/logout',
  response: OkResponseSchema,
  scope: 'public',
});

export const me = defineEndpoint({
  method: 'GET',
  path: '/auth/me',
  response: MeResponseSchema,
  scope: 'read',
});

export const patchMe = defineEndpoint({
  method: 'PATCH',
  path: '/auth/me',
  body: z.object({
    ...baseVersionField,
    name: z.string().min(1).max(100).optional(),
    avatarColor: PaletteColorSchema.optional(),
  }),
  response: MeResponseSchema,
  scope: 'rw',
  description: 'Update profile; email is read-only.',
});

export const register = defineEndpoint({
  method: 'POST',
  path: '/auth/register',
  body: z.object({ ...baseVersionField, name: z.string().min(1), email: z.string(), password }),
  response: MeResponseSchema,
  scope: 'public',
  description: 'Open registration mode only.',
});

export const inviteInfo = defineEndpoint({
  method: 'GET',
  path: '/auth/invite/:token',
  params: z.object({ token: z.string() }),
  response: z.object({ valid: z.boolean(), inviterName: z.string().nullable(), instanceName: z.string() }),
  scope: 'public',
});

export const acceptInvite = defineEndpoint({
  method: 'POST',
  path: '/auth/invite/:token',
  params: z.object({ token: z.string() }),
  body: z.object({ ...baseVersionField, name: z.string().min(1), email: z.string(), password }),
  response: MeResponseSchema,
  scope: 'public',
});

export const resetInfo = defineEndpoint({
  method: 'GET',
  path: '/auth/reset/:token',
  params: z.object({ token: z.string() }),
  response: z.object({ valid: z.boolean() }),
  scope: 'public',
});

export const resetPassword = defineEndpoint({
  method: 'POST',
  path: '/auth/reset/:token',
  params: z.object({ token: z.string() }),
  body: z.object({ ...baseVersionField, password }),
  response: OkResponseSchema,
  scope: 'public',
});

export const changePassword = defineEndpoint({
  method: 'POST',
  path: '/auth/password',
  body: z.object({ ...baseVersionField, current: z.string(), next: password }),
  response: OkResponseSchema,
  scope: 'rw',
  description: 'Revokes all other sessions.',
});
