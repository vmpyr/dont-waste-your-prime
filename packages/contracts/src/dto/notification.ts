import { z } from 'zod';
import { EpochMsSchema, IdSchema, LocalDateSchema } from '../primitives.ts';
import {
  ChannelKindSchema,
  NotificationKindSchema,
  ReminderStatusSchema,
  TokenScopeSchema,
} from '../enums.ts';

export const NotificationDTOSchema = z.object({
  id: IdSchema,
  kind: NotificationKindSchema,
  title: z.string(),
  body: z.string(),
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
  title: z.string(),
});
export type UpcomingReminderDTO = z.infer<typeof UpcomingReminderDTOSchema>;

const WebPushConfigSchema = z.object({ deviceName: z.string() });
const NtfyConfigSchema = z.object({ server: z.string(), topic: z.string(), hasToken: z.boolean() });
const GotifyConfigSchema = z.object({ url: z.string(), hasToken: z.boolean() });

// Redacted channel config per kind (secrets replaced by hasToken).
export const ChannelConfigSchema = z.union([WebPushConfigSchema, NtfyConfigSchema, GotifyConfigSchema]);
export type ChannelConfig = z.infer<typeof ChannelConfigSchema>;

export const ChannelDTOSchema = z.object({
  id: IdSchema,
  kind: ChannelKindSchema,
  name: z.string(),
  config: ChannelConfigSchema,
  enabled: z.boolean(),
  lastTestAt: EpochMsSchema.nullable(),
  lastError: z.string().nullable(),
  createdAt: EpochMsSchema,
  updatedAt: EpochMsSchema,
  version: z.number().int().min(0),
});
export type ChannelDTO = z.infer<typeof ChannelDTOSchema>;

// PushSubscription JSON (Web Push API), kept local to contracts.
export const PushSubscriptionSchema = z.object({
  endpoint: z.string(),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({ p256dh: z.string(), auth: z.string() }),
});
export type PushSubscription = z.infer<typeof PushSubscriptionSchema>;

export const ApiTokenDTOSchema = z.object({
  id: IdSchema,
  name: z.string(),
  scope: TokenScopeSchema,
  prefix: z.string(),
  createdAt: EpochMsSchema,
  lastUsedAt: EpochMsSchema.nullable(),
  revokedAt: EpochMsSchema.nullable(),
});
export type ApiTokenDTO = z.infer<typeof ApiTokenDTOSchema>;

// Admin invite row; url is only ever returned by the server (token_hash is never exposed).
export const InviteDTOSchema = z.object({
  id: IdSchema,
  url: z.string(),
  createdAt: EpochMsSchema,
  expiresAt: EpochMsSchema.nullable(),
  usedAt: EpochMsSchema.nullable(),
  revokedAt: EpochMsSchema.nullable(),
  usedBy: z.string().nullable(),
});
export type InviteDTO = z.infer<typeof InviteDTOSchema>;
