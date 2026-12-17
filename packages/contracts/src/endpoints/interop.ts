import { z } from 'zod';
import { defineEndpoint, OkResponseSchema } from '../endpoint.ts';
import { baseVersionField } from './shared.ts';
import { DtoTitleSchema, IdSchema, LocalDateSchema, TitleSchema } from '../primitives.ts';
import { TokenScopeSchema } from '../enums.ts';
import { ApiTokenDTOSchema } from '../dto/notification.ts';
import { ExportDataSchema } from '../dto/export.ts';

// Public ICS feed; served outside /api/v1 (secret per-space or all token).
export const getIcsFeed = defineEndpoint({
  method: 'GET',
  path: '/ics/:token.ics',
  params: z.object({ token: z.string().max(200) }),
  response: z.string(),
  scope: 'public',
  description: 'VCALENDAR text; outside the /api/v1 prefix.',
});

const IcsSampleEventSchema = z.object({
  title: DtoTitleSchema,
  allDay: z.boolean(),
  floating: z.boolean(),
  startDate: LocalDateSchema.nullable(),
  startAt: z.number().int().min(0).nullable(),
  endAt: z.number().int().min(0).nullable(),
});

export const importIcsPreview = defineEndpoint({
  method: 'POST',
  path: '/import/ics/preview',
  body: z.any(),
  multipart: true,
  response: z.object({
    fileId: z.string().max(200),
    count: z.number().int().min(0).max(5000),
    sample: z.array(IcsSampleEventSchema).max(3),
  }),
  scope: 'rw',
});

export const importIcs = defineEndpoint({
  method: 'POST',
  path: '/import/ics',
  body: z.object({ ...baseVersionField, fileId: z.string().max(200), spaceId: IdSchema }),
  response: z.object({ imported: z.number().int().min(0).max(20_000) }),
  scope: 'rw',
});

export const listTokens = defineEndpoint({
  method: 'GET',
  path: '/tokens',
  response: z.array(ApiTokenDTOSchema),
  scope: 'read',
});

export const createToken = defineEndpoint({
  method: 'POST',
  path: '/tokens',
  body: z.object({ ...baseVersionField, name: TitleSchema, scope: TokenScopeSchema }),
  response: z.object({ token: z.string().max(500) }),
  scope: 'rw',
  sensitive: true,
  description: 'Full token shown once; later reads only expose the prefix.',
});

export const deleteToken = defineEndpoint({
  method: 'DELETE',
  path: '/tokens/:id',
  params: z.object({ id: IdSchema }),
  response: OkResponseSchema,
  scope: 'rw',
});

export const exportData = defineEndpoint({
  method: 'GET',
  path: '/export',
  response: ExportDataSchema,
  scope: 'read',
  description: 'Full JSON backup.',
});

export const importJsonPreview = defineEndpoint({
  method: 'POST',
  path: '/import/json/preview',
  body: z.object({ ...baseVersionField, data: ExportDataSchema }),
  response: z.object({
    counts: z.object({
      spaces: z.number().int().min(0),
      projects: z.number().int().min(0),
      tasks: z.number().int().min(0),
      events: z.number().int().min(0),
      routines: z.number().int().min(0),
      blocks: z.number().int().min(0),
    }),
  }),
  scope: 'rw',
});

// mode=replace wipes the account's data first; default mode=merge adds the
// import alongside existing data (ids remapped).
export const importJson = defineEndpoint({
  method: 'POST',
  path: '/import/json',
  query: z.object({ mode: z.enum(['merge', 'replace']).optional() }),
  body: z.object({ ...baseVersionField, data: ExportDataSchema }),
  response: z.object({
    imported: z.object({
      spaces: z.number().int().min(0),
      projects: z.number().int().min(0),
      tasks: z.number().int().min(0),
      events: z.number().int().min(0),
      routines: z.number().int().min(0),
      blocks: z.number().int().min(0),
    }),
  }),
  scope: 'rw',
});

export const deleteAccount = defineEndpoint({
  method: 'DELETE',
  path: '/account',
  body: z.object({ ...baseVersionField, email: TitleSchema }),
  response: OkResponseSchema,
  scope: 'rw',
  description: 'Confirms email; status becomes pending_deletion.',
});
