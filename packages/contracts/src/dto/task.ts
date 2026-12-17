import { z } from 'zod';
import {
  DtoNotesMdSchema,
  DtoStringSchema,
  DtoTitleSchema,
  EpochMsSchema,
  IdSchema,
  LocalDateSchema,
  MinutesSchema,
  NotesMdSchema,
  PrioritySchema,
  TitleSchema,
} from '../primitives.ts';
import {
  ActivityKindSchema,
  ReflectionKindSchema,
  ReflectionReasonSchema,
  RemindersModeSchema,
  SkipReasonSchema,
  TaskStatusSchema,
  TimeEntrySourceSchema,
} from '../enums.ts';
import { ReminderRulesSchema } from '../reminders.ts';
import { TemplateValuesSchema } from '../templates.ts';

// Non-null for done and skipped tasks (skipped keeps the reason, actuals null).
export const TaskCompletionSchema = z.object({
  startedAt: EpochMsSchema.nullable(),
  finishedAt: EpochMsSchema.nullable(),
  durationMin: MinutesSchema,
  reflectionKind: ReflectionKindSchema.nullable(),
  reflectionReason: z.union([ReflectionReasonSchema, SkipReasonSchema]).nullable(),
  reflectionText: DtoStringSchema.nullable(),
  autoSkipped: z.boolean(),
  logged: z.boolean(),
});
export type TaskCompletion = z.infer<typeof TaskCompletionSchema>;

// missed/missedAt/autoSkipAt/nightPlaced/hasNotes/timerRunning are server-derived.
export const TaskDTOSchema = z.object({
  id: IdSchema,
  spaceId: IdSchema,
  projectId: IdSchema.nullable(),
  title: DtoTitleSchema,
  notesMd: DtoNotesMdSchema,
  templateValues: TemplateValuesSchema,
  estimateMin: MinutesSchema,
  startAt: EpochMsSchema.nullable(),
  endAt: EpochMsSchema.nullable(),
  deadlineAt: EpochMsSchema.nullable(),
  deadlineAllDay: z.boolean(),
  priority: PrioritySchema,
  status: TaskStatusSchema,
  remindersMode: RemindersModeSchema,
  reminders: ReminderRulesSchema,
  routineId: IdSchema.nullable(),
  occurrenceDate: LocalDateSchema.nullable(),
  periodKey: DtoStringSchema.nullable(),
  detached: z.boolean(),
  completion: TaskCompletionSchema.nullable(),
  missed: z.boolean(),
  missedAt: EpochMsSchema.nullable(),
  autoSkipAt: EpochMsSchema.nullable(),
  nightPlaced: z.boolean(),
  hasNotes: z.boolean(),
  timerRunning: z.boolean(),
  version: z.number().int().min(0),
  updatedAt: EpochMsSchema,
});
export type TaskDTO = z.infer<typeof TaskDTOSchema>;

export const TaskActivityDTOSchema = z.object({
  id: IdSchema,
  taskId: IdSchema,
  at: EpochMsSchema,
  kind: ActivityKindSchema,
  data: z.record(z.string(), z.unknown()).nullable(),
});
export type TaskActivityDTO = z.infer<typeof TaskActivityDTOSchema>;

export const TimeEntryDTOSchema = z.object({
  id: IdSchema,
  taskId: IdSchema,
  startAt: EpochMsSchema,
  endAt: EpochMsSchema.nullable(),
  source: TimeEntrySourceSchema,
  createdAt: EpochMsSchema,
  updatedAt: EpochMsSchema,
  version: z.number().int().min(0),
});
export type TimeEntryDTO = z.infer<typeof TimeEntryDTOSchema>;

export const TaskDetailDTOSchema = z.object({
  task: TaskDTOSchema,
  activity: z.array(TaskActivityDTOSchema),
  timeEntries: z.array(TimeEntryDTOSchema),
});
export type TaskDetailDTO = z.infer<typeof TaskDetailDTOSchema>;

// Quick-add / create body minus the client-generated id.
export const TaskDraftSchema = z.object({
  spaceId: IdSchema,
  projectId: IdSchema.optional(),
  title: TitleSchema,
  notesMd: NotesMdSchema.optional(),
  templateValues: TemplateValuesSchema.optional(),
  estimateMin: MinutesSchema.optional(),
  startAt: EpochMsSchema.optional(),
  endAt: EpochMsSchema.optional(),
  deadlineAt: EpochMsSchema.optional(),
  deadlineAllDay: z.boolean().optional(),
  priority: PrioritySchema.optional(),
  remindersMode: RemindersModeSchema.optional(),
  reminders: ReminderRulesSchema.optional(),
});
export type TaskDraft = z.infer<typeof TaskDraftSchema>;
