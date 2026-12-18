import { z } from 'zod';
import { defineEndpoint, OkResponseSchema } from '../endpoint.ts';
import { baseVersionField } from './shared.ts';
import { ProjectDTOSchema, SpaceDTOSchema } from '../dto/space.ts';
import {
  IconNameSchema,
  IdSchema,
  MinutesSchema,
  PaletteColorSchema,
  TitleSchema,
} from '../primitives.ts';
import { SpaceKindSchema } from '../enums.ts';
import { ReminderRulesSchema } from '../reminders.ts';

export const listSpaces = defineEndpoint({
  method: 'GET',
  path: '/spaces',
  query: z.object({ archived: z.coerce.number().int().min(0).max(1).optional() }),
  response: z.array(SpaceDTOSchema),
  scope: 'read',
});

export const createSpace = defineEndpoint({
  method: 'POST',
  path: '/spaces',
  body: z.object({
    ...baseVersionField,
    id: IdSchema,
    kind: SpaceKindSchema,
    name: TitleSchema,
    color: PaletteColorSchema,
    icon: IconNameSchema,
    visible: z.boolean().optional(),
    sortOrder: z.number().int().min(0).optional(),
    weeklyTargetMin: MinutesSchema.nullable().optional(),
    defaultReminders: ReminderRulesSchema.optional(),
  }),
  response: SpaceDTOSchema,
  scope: 'rw',
});

export const patchSpace = defineEndpoint({
  method: 'PATCH',
  path: '/spaces/:id',
  params: z.object({ id: IdSchema }),
  body: z.object({
    ...baseVersionField,
    name: TitleSchema.optional(),
    color: PaletteColorSchema.optional(),
    icon: IconNameSchema.optional(),
    visible: z.boolean().optional(),
    sortOrder: z.number().int().min(0).optional(),
    weeklyTargetMin: MinutesSchema.nullable().optional(),
    defaultReminders: ReminderRulesSchema.optional(),
  }),
  response: SpaceDTOSchema,
  scope: 'rw',
});

export const archiveSpace = defineEndpoint({
  method: 'POST',
  path: '/spaces/:id/archive',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField }),
  response: SpaceDTOSchema,
  scope: 'rw',
});

export const restoreSpace = defineEndpoint({
  method: 'POST',
  path: '/spaces/:id/restore',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField }),
  response: SpaceDTOSchema,
  scope: 'rw',
});

export const deleteSpace = defineEndpoint({
  method: 'DELETE',
  path: '/spaces/:id',
  params: z.object({ id: IdSchema }),
  response: OkResponseSchema,
  scope: 'rw',
  description: 'Archived spaces only; cascades items.',
});

export const reorderSpaces = defineEndpoint({
  method: 'POST',
  path: '/spaces/reorder',
  body: z.object({ ...baseVersionField, ids: z.array(IdSchema).max(500) }),
  response: OkResponseSchema,
  scope: 'rw',
});

export const createProject = defineEndpoint({
  method: 'POST',
  path: '/spaces/:id/projects',
  params: z.object({ id: IdSchema }),
  body: z.object({
    ...baseVersionField,
    id: IdSchema,
    name: TitleSchema,
    color: PaletteColorSchema,
    visible: z.boolean().optional(),
    sortOrder: z.number().int().min(0).optional(),
    weeklyTargetMin: MinutesSchema.nullable().optional(),
    defaultReminders: ReminderRulesSchema.optional(),
  }),
  response: ProjectDTOSchema,
  scope: 'rw',
});

export const patchProject = defineEndpoint({
  method: 'PATCH',
  path: '/projects/:id',
  params: z.object({ id: IdSchema }),
  body: z.object({
    ...baseVersionField,
    name: TitleSchema.optional(),
    color: PaletteColorSchema.optional(),
    visible: z.boolean().optional(),
    sortOrder: z.number().int().min(0).optional(),
    weeklyTargetMin: MinutesSchema.nullable().optional(),
    defaultReminders: ReminderRulesSchema.optional(),
  }),
  response: ProjectDTOSchema,
  scope: 'rw',
});

export const deleteProject = defineEndpoint({
  method: 'DELETE',
  path: '/projects/:id',
  params: z.object({ id: IdSchema }),
  response: OkResponseSchema,
  scope: 'rw',
});

export const restoreProject = defineEndpoint({
  method: 'POST',
  path: '/projects/:id/restore',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField }),
  response: ProjectDTOSchema,
  scope: 'rw',
});

export const rotateSpaceIcsToken = defineEndpoint({
  method: 'POST',
  path: '/spaces/:id/ics-token/rotate',
  params: z.object({ id: IdSchema }),
  body: z.object({ ...baseVersionField }),
  response: z.object({ icsToken: z.string() }),
  scope: 'rw',
});
