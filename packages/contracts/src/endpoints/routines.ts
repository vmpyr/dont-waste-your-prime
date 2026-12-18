import { z } from 'zod';
import { defineEndpoint, OkResponseSchema } from '../endpoint.ts';
import { baseVersionField } from './shared.ts';
import {
  IdSchema,
  MinutesSchema,
  NotesMdSchema,
  PrioritySchema,
  TitleSchema,
} from '../primitives.ts';
import { RemindersModeSchema } from '../enums.ts';
import {
  ROUTINE_MODES,
  RoutineDetailDTOSchema,
  RoutineDTOSchema,
  RoutineDraftSchema,
} from '../dto/routine.ts';
import { RoutinePreviewResponseSchema } from '../dto/calendar.ts';
import {
  FlexibleRuleSchema,
  MAX_SCHEDULE_SEGMENTS,
  RecurrenceRuleSchema,
  ScheduleSegmentSchema,
} from '../recurrence.ts';
import { ReminderRulesSchema } from '../reminders.ts';
import { TemplateFieldsSchema } from '../templates.ts';

export const listRoutines = defineEndpoint({
  method: 'GET',
  path: '/routines',
  response: z.array(RoutineDTOSchema),
  scope: 'read',
});

export const createRoutine = defineEndpoint({
  method: 'POST',
  path: '/routines',
  body: z.object({ ...baseVersionField, ...RoutineDraftSchema.shape, id: IdSchema }),
  response: RoutineDTOSchema,
  scope: 'rw',
});

export const getRoutine = defineEndpoint({
  method: 'GET',
  path: '/routines/:id',
  params: z.object({ id: IdSchema }),
  response: RoutineDetailDTOSchema,
  scope: 'read',
  description: 'Includes stats (adherence, streaks, 12-week series).',
});

export const patchRoutine = defineEndpoint({
  method: 'PATCH',
  path: '/routines/:id',
  params: z.object({ id: IdSchema }),
  body: z.object({
    ...baseVersionField,
    spaceId: IdSchema.optional(),
    projectId: IdSchema.nullable().optional(),
    title: TitleSchema.optional(),
    mode: z.enum(ROUTINE_MODES).optional(),
    schedule: z.array(ScheduleSegmentSchema).max(MAX_SCHEDULE_SEGMENTS).optional(),
    estimateMin: MinutesSchema.optional(),
    priority: PrioritySchema.optional(),
    remindersMode: RemindersModeSchema.optional(),
    reminders: ReminderRulesSchema.optional(),
    noteTemplate: TemplateFieldsSchema.optional(),
    defaultNotesMd: NotesMdSchema.optional(),
  }),
  response: RoutineDTOSchema,
  scope: 'rw',
  description: 'Schedule changes append a segment effectiveFrom today.',
});

export const archiveRoutine = defineEndpoint({
  method: 'POST',
  path: '/routines/:id/archive',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField }),
  response: RoutineDTOSchema,
  scope: 'rw',
});

export const unarchiveRoutine = defineEndpoint({
  method: 'POST',
  path: '/routines/:id/unarchive',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField }),
  response: RoutineDTOSchema,
  scope: 'rw',
});

export const deleteRoutine = defineEndpoint({
  method: 'DELETE',
  path: '/routines/:id',
  params: z.object({ id: IdSchema }),
  response: OkResponseSchema,
  scope: 'rw',
  description: 'Permanent delete; occurrences cascade.',
});

export const restoreRoutine = defineEndpoint({
  method: 'POST',
  path: '/routines/:id/restore',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField }),
  response: RoutineDTOSchema,
  scope: 'rw',
});

// Next 10 occurrences + mini-month dates; nothing persisted.
export const previewRoutine = defineEndpoint({
  method: 'POST',
  path: '/routines/preview',
  body: z.object({
    ...baseVersionField,
    mode: z.enum(ROUTINE_MODES),
    rule: z.union([RecurrenceRuleSchema, FlexibleRuleSchema]),
  }),
  response: RoutinePreviewResponseSchema,
  scope: 'rw',
});
