import { z } from 'zod';
import { defineEndpoint, OkResponseSchema } from '../endpoint.ts';
import { baseVersionField } from './shared.ts';
import {
  EpochMsSchema,
  IdSchema,
  MinutesSchema,
  NotesMdSchema,
  PrioritySchema,
  TitleSchema,
} from '../primitives.ts';
import {
  ReflectionReasonSchema,
  RemindersModeSchema,
  ScopeSchema,
  SkipReasonSchema,
} from '../enums.ts';
import { TaskDTOSchema, TaskDetailDTOSchema, TaskDraftSchema } from '../dto/task.ts';
import { ReminderRulesSchema } from '../reminders.ts';
import { TemplateValuesSchema } from '../templates.ts';

// `view=unscheduled` backlog + flexible leftovers; `view=overdue` missed items.
export const listTasks = defineEndpoint({
  method: 'GET',
  path: '/tasks',
  query: z.object({ view: z.enum(['unscheduled', 'overdue']) }),
  response: z.array(TaskDTOSchema),
  scope: 'read',
});

export const getTask = defineEndpoint({
  method: 'GET',
  path: '/tasks/:id',
  params: z.object({ id: IdSchema }),
  response: TaskDetailDTOSchema,
  scope: 'read',
});

export const createTask = defineEndpoint({
  method: 'POST',
  path: '/tasks',
  body: z.object({ ...baseVersionField, ...TaskDraftSchema.shape, id: IdSchema }),
  response: TaskDTOSchema,
  scope: 'rw',
});

// Completion-record editing on closed tasks (drawer, any time after closing).
export const CompletionEditSchema = z.object({
  startedAt: EpochMsSchema.optional(),
  finishedAt: EpochMsSchema.optional(),
  reflectionReason: z.union([ReflectionReasonSchema, SkipReasonSchema]).nullable().optional(),
  reflectionText: NotesMdSchema.nullable().optional(),
});
export type CompletionEdit = z.infer<typeof CompletionEditSchema>;

export const patchTask = defineEndpoint({
  method: 'PATCH',
  path: '/tasks/:id',
  params: z.object({ id: IdSchema }),
  query: z.object({ scope: ScopeSchema.optional() }),
  body: z.object({
    ...baseVersionField,
    spaceId: IdSchema.optional(),
    projectId: IdSchema.nullable().optional(),
    title: TitleSchema.optional(),
    notesMd: NotesMdSchema.optional(),
    templateValues: TemplateValuesSchema.optional(),
    estimateMin: MinutesSchema.optional(),
    startAt: EpochMsSchema.nullable().optional(),
    endAt: EpochMsSchema.nullable().optional(),
    deadlineAt: EpochMsSchema.nullable().optional(),
    deadlineAllDay: z.boolean().optional(),
    priority: PrioritySchema.optional(),
    remindersMode: RemindersModeSchema.optional(),
    reminders: ReminderRulesSchema.optional(),
    completion: CompletionEditSchema.optional(),
  }),
  response: TaskDTOSchema,
  scope: 'rw',
});

export const deleteTask = defineEndpoint({
  method: 'DELETE',
  path: '/tasks/:id',
  params: z.object({ id: IdSchema }),
  query: z.object({ scope: ScopeSchema.optional() }),
  response: OkResponseSchema,
  scope: 'rw',
  description: 'Soft delete; occurrences accept scope.',
});

export const restoreTask = defineEndpoint({
  method: 'POST',
  path: '/tasks/:id/restore',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField }),
  response: TaskDTOSchema,
  scope: 'rw',
});

export const scheduleTask = defineEndpoint({
  method: 'POST',
  path: '/tasks/:id/schedule',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField, startAt: EpochMsSchema, endAt: EpochMsSchema }),
  response: TaskDTOSchema,
  scope: 'rw',
});

export const unscheduleTask = defineEndpoint({
  method: 'POST',
  path: '/tasks/:id/unschedule',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField }),
  response: TaskDTOSchema,
  scope: 'rw',
});

export const completeTask = defineEndpoint({
  method: 'POST',
  path: '/tasks/:id/complete',
  params: z.object({ id: IdSchema }),
  body: z.object({
    ...baseVersionField,
    finishedAt: EpochMsSchema,
    startedAt: EpochMsSchema,
    reflectionReason: ReflectionReasonSchema.optional(),
    reflectionText: NotesMdSchema.optional(),
    notesMd: NotesMdSchema.optional(),
    templateValues: TemplateValuesSchema.optional(),
  }),
  response: TaskDTOSchema,
  scope: 'rw',
});

export const skipTask = defineEndpoint({
  method: 'POST',
  path: '/tasks/:id/skip',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField, reason: SkipReasonSchema, text: NotesMdSchema.optional() }),
  response: TaskDTOSchema,
  scope: 'rw',
});

export const reopenTask = defineEndpoint({
  method: 'POST',
  path: '/tasks/:id/reopen',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField }),
  response: TaskDTOSchema,
  scope: 'rw',
  description: 'Undo done/skipped.',
});

// After a drag-move of an occurrence: apply the move to following/all.
export const applyMove = defineEndpoint({
  method: 'POST',
  path: '/tasks/:id/apply-move',
  params: z.object({ id: IdSchema }),
  query: z.object({ scope: z.enum(['following', 'all']) }),
  body: z.object({ ...baseVersionField }),
  response: TaskDTOSchema,
  scope: 'rw',
});

export const duplicateTask = defineEndpoint({
  method: 'POST',
  path: '/tasks/:id/duplicate',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField }),
  response: TaskDTOSchema,
  scope: 'rw',
});
