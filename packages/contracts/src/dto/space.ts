import { z } from 'zod';
import {
  EpochMsSchema,
  IdSchema,
  IconNameSchema,
  LocalDateSchema,
  MinutesSchema,
  PaletteColorSchema,
} from '../primitives.ts';
import { SpaceKindSchema } from '../enums.ts';
import { ReminderRuleSchema } from '../reminders.ts';

export const ProjectDTOSchema = z.object({
  id: IdSchema,
  spaceId: IdSchema,
  name: z.string(),
  color: PaletteColorSchema,
  visible: z.boolean(),
  archivedAt: EpochMsSchema.nullable(),
  sortOrder: z.number().int().min(0),
  weeklyTargetMin: MinutesSchema.nullable(),
  defaultReminders: z.array(ReminderRuleSchema),
  createdAt: EpochMsSchema,
  updatedAt: EpochMsSchema,
  version: z.number().int().min(0),
});
export type ProjectDTO = z.infer<typeof ProjectDTOSchema>;

export const SpaceDTOSchema = z.object({
  id: IdSchema,
  kind: SpaceKindSchema,
  name: z.string(),
  color: PaletteColorSchema,
  icon: IconNameSchema,
  visible: z.boolean(),
  archivedAt: EpochMsSchema.nullable(),
  sortOrder: z.number().int().min(0),
  weeklyTargetMin: MinutesSchema.nullable(),
  defaultReminders: z.array(ReminderRuleSchema),
  icsToken: z.string().nullable(),
  projects: z.array(ProjectDTOSchema),
  createdAt: EpochMsSchema,
  updatedAt: EpochMsSchema,
  version: z.number().int().min(0),
});
export type SpaceDTO = z.infer<typeof SpaceDTOSchema>;

// Weekly done/planned/target minutes per space + nested projects.
export const ProjectTargetSchema = z.object({
  projectId: IdSchema,
  done: MinutesSchema,
  planned: MinutesSchema,
  target: MinutesSchema.nullable(),
});
export type ProjectTarget = z.infer<typeof ProjectTargetSchema>;

export const SpaceTargetSchema = z.object({
  spaceId: IdSchema,
  done: MinutesSchema,
  planned: MinutesSchema,
  target: MinutesSchema.nullable(),
  projects: z.array(ProjectTargetSchema),
});
export type SpaceTarget = z.infer<typeof SpaceTargetSchema>;

export const TargetDTOSchema = z.object({
  week: LocalDateSchema,
  spaces: z.array(SpaceTargetSchema),
});
export type TargetDTO = z.infer<typeof TargetDTOSchema>;
