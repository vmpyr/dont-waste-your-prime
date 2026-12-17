import { z } from 'zod';
import {
  DtoStringSchema,
  DtoTitleSchema,
  EpochMsSchema,
  IdSchema,
  MinutesSchema,
  NotesMdSchema,
  PrioritySchema,
  TitleSchema,
} from '../primitives.ts';
import { RemindersModeSchema } from '../enums.ts';
import { MAX_SCHEDULE_SEGMENTS, ScheduleSegmentSchema } from '../recurrence.ts';
import { ReminderRulesSchema } from '../reminders.ts';
import { TemplateFieldsSchema } from '../templates.ts';

export const ROUTINE_MODES = ['fixed', 'flexible'] as const;
export type RoutineMode = (typeof ROUTINE_MODES)[number];

export const RoutineDTOSchema = z.object({
  id: IdSchema,
  spaceId: IdSchema,
  projectId: IdSchema.nullable(),
  title: DtoTitleSchema,
  mode: z.enum(ROUTINE_MODES),
  schedule: z.array(ScheduleSegmentSchema),
  estimateMin: MinutesSchema,
  priority: PrioritySchema,
  remindersMode: RemindersModeSchema,
  reminders: ReminderRulesSchema,
  noteTemplate: TemplateFieldsSchema,
  defaultNotesMd: DtoStringSchema,
  archivedAt: EpochMsSchema.nullable(),
  createdAt: EpochMsSchema,
  updatedAt: EpochMsSchema,
  version: z.number().int().min(0),
});
export type RoutineDTO = z.infer<typeof RoutineDTOSchema>;

// Adherence as 0..1 fraction; series12w = weekly adherence for last 12 weeks.
export const RoutineStatsSchema = z.object({
  adherence: z.object({
    week: z.number().min(0).max(1).nullable(),
    month: z.number().min(0).max(1).nullable(),
    all: z.number().min(0).max(1).nullable(),
  }),
  currentStreak: z.number().int().min(0),
  bestStreak: z.number().int().min(0),
  series12w: z.array(z.number().min(0).max(1).nullable()),
});
export type RoutineStats = z.infer<typeof RoutineStatsSchema>;

// `GET /routines/:id` — list responses omit stats.
export const RoutineDetailDTOSchema = RoutineDTOSchema.extend({ stats: RoutineStatsSchema });
export type RoutineDetailDTO = z.infer<typeof RoutineDetailDTOSchema>;

// Quick-add / create body minus the client-generated id.
export const RoutineDraftSchema = z.object({
  spaceId: IdSchema,
  projectId: IdSchema.nullable().optional(),
  title: TitleSchema,
  mode: z.enum(ROUTINE_MODES),
  schedule: z.array(ScheduleSegmentSchema).max(MAX_SCHEDULE_SEGMENTS),
  estimateMin: MinutesSchema.optional(),
  priority: PrioritySchema.optional(),
  remindersMode: RemindersModeSchema.optional(),
  reminders: ReminderRulesSchema.optional(),
  noteTemplate: TemplateFieldsSchema.optional(),
  defaultNotesMd: NotesMdSchema.optional(),
});
export type RoutineDraft = z.infer<typeof RoutineDraftSchema>;
