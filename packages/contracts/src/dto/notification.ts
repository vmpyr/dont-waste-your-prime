import { z } from 'zod';
import {
  DtoStringSchema,
  DtoTitleSchema,
  EpochMsSchema,
  IdSchema,
  LocalDateSchema,
  MAX_STRING,
} from '../primitives.ts';
import {
  ChannelKindSchema,
  NotificationKindSchema,
  ReminderStatusSchema,
  TokenScopeSchema,
} from '../enums.ts';

export const NotificationDTOSchema = z.object({
  id: IdSchema,
  kind: NotificationKindSchema,
  title: DtoTitleSchema,
  body: DtoStringSchema,
  itemKind: z.enum(['task', 'event']).nullable(),
  itemId: IdSchema.nullable(),
  occurrenceKey: LocalDateSchema.nullable(),
  createdAt: EpochMsSchema,
  readAt: EpochMsSchema.nullable(),
});
export type NotificationDTO = z.infer<typeof NotificationDTOSchema>;

// Reminder rows surfaced in `GET /upcoming`; title joined for display.
export const UpcomingReminderDTOSchema = z.object({
  id: IdSchema,
  itemKind: z.enum(['task', 'event']),
  itemId: IdSchema,
  occurrenceKey: LocalDateSchema.nullable(),
  fireAt: EpochMsSchema,
  status: ReminderStatusSchema,
  snoozed: z.boolean(),
  title: DtoTitleSchema,
});
export type UpcomingReminderDTO = z.infer<typeof UpcomingReminderDTOSchema>;

const WebPushConfigSchema = z.object({ deviceName: DtoStringSchema });
const NtfyConfigSchema = z.object({
  server: DtoStringSchema,
  topic: DtoStringSchema,
  hasToken: z.boolean(),
});
const GotifyConfigSchema = z.object({ url: DtoStringSchema, hasToken: z.boolean() });

// Redacted channel config per kind (secrets replaced by hasToken).
export const ChannelConfigSchema = z.union([
  WebPushConfigSchema,
  NtfyConfigSchema,
  GotifyConfigSchema,
]);
export type ChannelConfig = z.infer<typeof ChannelConfigSchema>;

export const ChannelDTOSchema = z.object({
  id: IdSchema,
  kind: ChannelKindSchema,
  name: DtoTitleSchema,
  config: ChannelConfigSchema,
  enabled: z.boolean(),
  lastTestAt: EpochMsSchema.nullable(),
  lastError: DtoStringSchema.nullable(),
  createdAt: EpochMsSchema,
  updatedAt: EpochMsSchema,
  version: z.number().int().min(0),
  /** True when the stored config can't be decrypted (secret key changed). */
  configError: z.boolean().optional(),
});
export type ChannelDTO = z.infer<typeof ChannelDTOSchema>;

// PushSubscription JSON (Web Push API), kept local to contracts.
export const PushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(2048),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({ p256dh: z.string().max(MAX_STRING), auth: z.string().max(MAX_STRING) }),
});
export type PushSubscription = z.infer<typeof PushSubscriptionSchema>;

export const ApiTokenDTOSchema = z.object({
  id: IdSchema,
  name: DtoTitleSchema,
  scope: TokenScopeSchema,
  prefix: DtoStringSchema,
  createdAt: EpochMsSchema,
  lastUsedAt: EpochMsSchema.nullable(),
  revokedAt: EpochMsSchema.nullable(),
});
export type ApiTokenDTO = z.infer<typeof ApiTokenDTOSchema>;

// Admin invite row; url is only ever returned once at creation (token_hash is
// never exposed; the list shows status/expiry with url=null).
export const InviteDTOSchema = z.object({
  id: IdSchema,
  url: DtoStringSchema.nullable(),
  createdAt: EpochMsSchema,
  expiresAt: EpochMsSchema.nullable(),
  usedAt: EpochMsSchema.nullable(),
  revokedAt: EpochMsSchema.nullable(),
  usedBy: DtoStringSchema.nullable(),
});
export type InviteDTO = z.infer<typeof InviteDTOSchema>;
