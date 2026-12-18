import { z } from 'zod';
import { defineEndpoint, OkResponseSchema } from '../endpoint.ts';
import { baseVersionField } from './shared.ts';
import { EpochMsSchema, IdSchema } from '../primitives.ts';
import { TimeEntryDTOSchema } from '../dto/task.ts';

export const createTimeEntry = defineEndpoint({
  method: 'POST',
  path: '/tasks/:id/time-entries',
  params: z.object({ id: IdSchema }),
  body: z.object({
    ...baseVersionField,
    id: IdSchema.optional(),
    startAt: EpochMsSchema,
    endAt: EpochMsSchema.optional(),
  }),
  response: TimeEntryDTOSchema,
  scope: 'rw',
  description: 'Manual time log.',
});

export const patchTimeEntry = defineEndpoint({
  method: 'PATCH',
  path: '/time-entries/:id',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField, startAt: EpochMsSchema.optional(), endAt: EpochMsSchema.optional() }),
  response: TimeEntryDTOSchema,
  scope: 'rw',
});

export const deleteTimeEntry = defineEndpoint({
  method: 'DELETE',
  path: '/time-entries/:id',
  params: z.object({ id: IdSchema }),
  response: OkResponseSchema,
  scope: 'rw',
});
