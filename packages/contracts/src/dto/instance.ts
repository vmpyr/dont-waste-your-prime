import { z } from 'zod';
import { RegistrationModeSchema } from '../enums.ts';

// Public `GET /instance` payload.
export const InstanceDTOSchema = z.object({
  name: z.string(),
  registrationMode: RegistrationModeSchema,
  setupDone: z.boolean(),
  version: z.string(),
  sourceUrl: z.string(),
  vapidPublicKey: z.string().nullable(),
});
export type InstanceDTO = z.infer<typeof InstanceDTOSchema>;

export const DB_BACKENDS = ['sqlite', 'postgres'] as const;
export type DbBackend = (typeof DB_BACKENDS)[number];

export const AdminInstanceDTOSchema = z.object({
  dbBackend: z.enum(DB_BACKENDS),
  dbLocation: z.string(),
  version: z.string(),
  name: z.string(),
  registrationMode: RegistrationModeSchema,
});
export type AdminInstanceDTO = z.infer<typeof AdminInstanceDTOSchema>;
