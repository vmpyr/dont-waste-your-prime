import { z } from 'zod';
import { defineEndpoint, OkResponseSchema, Paginated, PaginationQuery } from '../endpoint.ts';
import { baseVersionField } from './shared.ts';
import { EpochMsSchema, IdSchema } from '../primitives.ts';
import { SnoozePresetSchema } from '../enums.ts';
import { NotificationDTOSchema } from '../dto/notification.ts';

export const listNotifications = defineEndpoint({
  method: 'GET',
  path: '/notifications',
  query: PaginationQuery,
  response: Paginated(NotificationDTOSchema),
  scope: 'read',
});

export const readAllNotifications = defineEndpoint({
  method: 'POST',
  path: '/notifications/read-all',
  body: z.object({ ...baseVersionField }),
  response: OkResponseSchema,
  scope: 'rw',
});

export const readNotification = defineEndpoint({
  method: 'POST',
  path: '/notifications/:id/read',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField }),
  response: NotificationDTOSchema,
  scope: 'rw',
});

export const snoozeNotification = defineEndpoint({
  method: 'POST',
  path: '/notifications/:id/snooze',
  params: z.object({ id: IdSchema }),
  body: z
    .object({
      ...baseVersionField,
      preset: SnoozePresetSchema.optional(),
      until: EpochMsSchema.optional(),
    })
    .refine((body) => (body.preset != null) !== (body.until != null), {
      message: 'exactly one of preset or until must be set',
    }),
  response: NotificationDTOSchema,
  scope: 'rw',
});

// Signed action token; no session needed.
export const notifyAction = defineEndpoint({
  method: 'POST',
  path: '/notify/action',
  query: z.object({ t: z.string() }),
  response: OkResponseSchema,
  scope: 'public',
  idempotent: false,
});
