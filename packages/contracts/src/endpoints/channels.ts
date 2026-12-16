import { z } from 'zod';
import { defineEndpoint, OkResponseSchema } from '../endpoint.ts';
import { baseVersionField } from './shared.ts';
import { IdSchema } from '../primitives.ts';
import { ChannelDTOSchema, PushSubscriptionSchema } from '../dto/notification.ts';

// WebPush channels are created via POST /channels/webpush only.
export const createChannel = defineEndpoint({
  method: 'POST',
  path: '/channels',
  body: z.discriminatedUnion('kind', [
    z.object({
      ...baseVersionField,
      id: IdSchema,
      kind: z.literal('ntfy'),
      name: z.string().min(1),
      config: z.object({ server: z.string(), topic: z.string(), token: z.string().optional() }),
    }),
    z.object({
      ...baseVersionField,
      id: IdSchema,
      kind: z.literal('gotify'),
      name: z.string().min(1),
      config: z.object({ url: z.string(), token: z.string().optional() }),
    }),
  ]),
  response: ChannelDTOSchema,
  scope: 'rw',
});

export const listChannels = defineEndpoint({
  method: 'GET',
  path: '/channels',
  response: z.array(ChannelDTOSchema),
  scope: 'read',
});

const ntfyConfigPatch = z.object({ server: z.string().optional(), topic: z.string().optional(), token: z.string().optional() });
const gotifyConfigPatch = z.object({ url: z.string().optional(), token: z.string().optional() });

export const patchChannel = defineEndpoint({
  method: 'PATCH',
  path: '/channels/:id',
  params: z.object({ id: IdSchema }),
  body: z.object({
    ...baseVersionField,
    name: z.string().min(1).optional(),
    enabled: z.boolean().optional(),
    config: z.union([ntfyConfigPatch, gotifyConfigPatch]).optional(),
  }),
  response: ChannelDTOSchema,
  scope: 'rw',
});

export const deleteChannel = defineEndpoint({
  method: 'DELETE',
  path: '/channels/:id',
  params: z.object({ id: IdSchema }),
  response: OkResponseSchema,
  scope: 'rw',
});

export const testChannel = defineEndpoint({
  method: 'POST',
  path: '/channels/:id/test',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField }),
  response: z.object({ ok: z.boolean(), error: z.string().optional() }),
  scope: 'rw',
});

export const createWebPushChannel = defineEndpoint({
  method: 'POST',
  path: '/channels/webpush',
  body: z.object({ ...baseVersionField, subscription: PushSubscriptionSchema, deviceName: z.string().min(1) }),
  response: ChannelDTOSchema,
  scope: 'rw',
});
