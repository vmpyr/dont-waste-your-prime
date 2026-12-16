import { z } from 'zod';
import { EpochMsSchema, IdSchema } from '../primitives.ts';
import { RoleSchema, UserStatusSchema } from '../enums.ts';
import { UserSettingsSchema } from '../settings.ts';

export const UserDTOSchema = z.object({
  id: IdSchema,
  email: z.string(),
  name: z.string(),
  role: RoleSchema,
  status: UserStatusSchema,
  avatarColor: z.string(),
  createdAt: EpochMsSchema,
  lastActiveAt: EpochMsSchema.nullable(),
});
export type UserDTO = z.infer<typeof UserDTOSchema>;

export const AdminUserDTOSchema = UserDTOSchema.extend({
  deletionRequestedAt: EpochMsSchema.nullable(),
});
export type AdminUserDTO = z.infer<typeof AdminUserDTOSchema>;

// `GET /auth/me`, login/register/setup responses: `{user, settings}`.
export const MeResponseSchema = z.object({ user: UserDTOSchema, settings: UserSettingsSchema });
export type MeResponse = z.infer<typeof MeResponseSchema>;
export type SessionInfo = MeResponse;
