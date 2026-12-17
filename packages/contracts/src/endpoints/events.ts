import { z } from 'zod';
import { defineEndpoint, OkResponseSchema } from '../endpoint.ts';
import { baseVersionField } from './shared.ts';
import {
  EpochMsSchema,
  IdSchema,
  LocalDateSchema,
  LocalDateTimeSchema,
  NotesMdSchema,
  TitleSchema,
  TimeZoneSchema,
} from '../primitives.ts';
import { RemindersModeSchema, ScopeSchema, SinceLabelSchema } from '../enums.ts';
import { EventDTOSchema, EventDraftSchema } from '../dto/event.ts';
import { RecurrenceRuleSchema } from '../recurrence.ts';
import { ReminderRulesSchema } from '../reminders.ts';

export const listEvents = defineEndpoint({
  method: 'GET',
  path: '/events',
  response: z.array(EventDTOSchema),
  scope: 'read',
});

export const createEvent = defineEndpoint({
  method: 'POST',
  path: '/events',
  body: z.object({ ...baseVersionField, ...EventDraftSchema.shape, id: IdSchema }),
  response: EventDTOSchema,
  scope: 'rw',
});

export const getEvent = defineEndpoint({
  method: 'GET',
  path: '/events/:id',
  params: z.object({ id: IdSchema }),
  response: EventDTOSchema,
  scope: 'read',
});

export const patchEvent = defineEndpoint({
  method: 'PATCH',
  path: '/events/:id',
  params: z.object({ id: IdSchema }),
  query: z.object({ scope: ScopeSchema.optional(), occurrence: LocalDateSchema.optional() }),
  body: z.object({
    ...baseVersionField,
    spaceId: IdSchema.optional(),
    projectId: IdSchema.nullable().optional(),
    title: TitleSchema.optional(),
    notesMd: NotesMdSchema.optional(),
    allDay: z.boolean().optional(),
    floating: z.boolean().optional(),
    busy: z.boolean().optional(),
    tz: TimeZoneSchema.optional(),
    startAt: EpochMsSchema.nullable().optional(),
    endAt: EpochMsSchema.nullable().optional(),
    startLocal: LocalDateTimeSchema.nullable().optional(),
    endLocal: LocalDateTimeSchema.nullable().optional(),
    startDate: LocalDateSchema.nullable().optional(),
    endDate: LocalDateSchema.nullable().optional(),
    recurrence: RecurrenceRuleSchema.nullable().optional(),
    sinceYear: z.number().int().min(1).nullable().optional(),
    sinceLabel: SinceLabelSchema.nullable().optional(),
    remindersMode: RemindersModeSchema.optional(),
    reminders: ReminderRulesSchema.optional(),
  }),
  response: EventDTOSchema,
  scope: 'rw',
});

export const deleteEvent = defineEndpoint({
  method: 'DELETE',
  path: '/events/:id',
  params: z.object({ id: IdSchema }),
  query: z.object({ scope: ScopeSchema.optional(), occurrence: LocalDateSchema.optional() }),
  response: OkResponseSchema,
  scope: 'rw',
});

export const restoreEvent = defineEndpoint({
  method: 'POST',
  path: '/events/:id/restore',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField }),
  response: EventDTOSchema,
  scope: 'rw',
});
