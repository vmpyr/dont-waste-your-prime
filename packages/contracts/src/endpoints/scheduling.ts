import { z } from 'zod';
import { defineEndpoint, OkResponseSchema } from '../endpoint.ts';
import { baseVersionField } from './shared.ts';
import {
  EpochMsSchema,
  IdSchema,
  LocalTimeSchema,
  TitleSchema,
  WeekdaySchema,
} from '../primitives.ts';
import { UnfitReasonSchema } from '../enums.ts';
import {
  PlanProposalSchema,
  PlanUnfitSchema,
  SchedulingContextSchema,
  SuggestedSlotSchema,
} from '../dto/scheduling.ts';
import { BlockDTOSchema } from '../dto/block.ts';

export const suggestTask = defineEndpoint({
  method: 'POST',
  path: '/suggest',
  body: z.object({
    ...baseVersionField,
    taskId: IdSchema,
    allowAfterDeadline: z.boolean().optional(),
  }),
  response: z.object({
    slots: z.array(SuggestedSlotSchema),
    reasonIfEmpty: UnfitReasonSchema.nullable(),
  }),
  scope: 'rw',
});

export const getSchedulingContext = defineEndpoint({
  method: 'GET',
  path: '/scheduling/context',
  query: z.object({ from: z.coerce.number().int().min(0), to: z.coerce.number().int().min(0) }),
  response: SchedulingContextSchema,
  scope: 'read',
  description: 'Drag-hint input; productivity is 7×96 weekday×15min bins.',
});

const PlanFiltersSchema = z.object({
  onlyHighPriority: z.boolean().optional(),
  onlyDeadlines: z.boolean().optional(),
});

export const planDayWeek = defineEndpoint({
  method: 'POST',
  path: '/plan',
  body: z.object({
    ...baseVersionField,
    scope: z.enum(['day', 'week']),
    filters: PlanFiltersSchema.optional(),
  }),
  response: z.object({ proposals: z.array(PlanProposalSchema), unfit: z.array(PlanUnfitSchema) }),
  scope: 'rw',
  description: 'Nothing persisted until accept.',
});

export const acceptPlan = defineEndpoint({
  method: 'POST',
  path: '/plan/accept',
  body: z.object({
    ...baseVersionField,
    placements: z
      .array(z.object({ taskId: IdSchema, startAt: EpochMsSchema, endAt: EpochMsSchema }))
      .max(500),
  }),
  response: OkResponseSchema,
  scope: 'rw',
});

// 'Never here' rejection only; 'not this time' is plan-session state.
export const rejectSuggestion = defineEndpoint({
  method: 'POST',
  path: '/suggest/reject',
  body: z.object({
    ...baseVersionField,
    taskId: IdSchema.nullable().optional(),
    startAt: EpochMsSchema,
    endAt: EpochMsSchema,
  }),
  response: OkResponseSchema,
  scope: 'rw',
});

export const listBlocks = defineEndpoint({
  method: 'GET',
  path: '/blocks',
  response: z.array(BlockDTOSchema),
  scope: 'read',
});

export const createBlock = defineEndpoint({
  method: 'POST',
  path: '/blocks',
  body: z.object({
    ...baseVersionField,
    id: IdSchema,
    kind: z.literal('explicit'),
    name: TitleSchema,
    weekdays: z.array(WeekdaySchema).min(1).max(7),
    start: LocalTimeSchema,
    end: LocalTimeSchema,
    suppressed: z.boolean().optional(),
  }),
  response: BlockDTOSchema,
  scope: 'rw',
});

export const patchBlock = defineEndpoint({
  method: 'PATCH',
  path: '/blocks/:id',
  params: z.object({ id: IdSchema }),
  body: z.object({
    ...baseVersionField,
    name: TitleSchema.optional(),
    weekdays: z.array(WeekdaySchema).min(1).max(7).optional(),
    start: LocalTimeSchema.optional(),
    end: LocalTimeSchema.optional(),
    suppressed: z.boolean().optional(),
  }),
  response: BlockDTOSchema,
  scope: 'rw',
});

export const deleteBlock = defineEndpoint({
  method: 'DELETE',
  path: '/blocks/:id',
  params: z.object({ id: IdSchema }),
  response: OkResponseSchema,
  scope: 'rw',
  description: 'Deleting a learned block suppresses it instead.',
});

export const confirmBlock = defineEndpoint({
  method: 'POST',
  path: '/blocks/:id/confirm',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField }),
  response: BlockDTOSchema,
  scope: 'rw',
  description: 'Learned block becomes explicit.',
});

export const resetLearnedBlocks = defineEndpoint({
  method: 'POST',
  path: '/blocks/learned/reset',
  body: z.object({ ...baseVersionField }),
  response: OkResponseSchema,
  scope: 'rw',
});

export const recomputeLearnedBlocks = defineEndpoint({
  method: 'POST',
  path: '/blocks/learned/recompute',
  body: z.object({ ...baseVersionField }),
  response: OkResponseSchema,
  scope: 'rw',
});
