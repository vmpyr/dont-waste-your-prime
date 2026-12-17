import { z } from 'zod';
import {
  DtoStringSchema,
  DtoTitleSchema,
  EpochMsSchema,
  IdSchema,
  LocalDateSchema,
  LocalDateTimeSchema,
  NotesMdSchema,
  TitleSchema,
  TimeZoneSchema,
} from '../primitives.ts';
import { RemindersModeSchema, SinceLabelSchema } from '../enums.ts';
import { RecurrenceRuleSchema } from '../recurrence.ts';
import { ReminderRulesSchema } from '../reminders.ts';

// Patch applied to a single occurrence.
export const EventOverridePatchSchema = z.object({
  title: DtoTitleSchema.optional(),
  notesMd: DtoStringSchema.optional(),
  startAt: EpochMsSchema.optional(),
  endAt: EpochMsSchema.optional(),
  startLocal: LocalDateTimeSchema.optional(),
  endLocal: LocalDateTimeSchema.optional(),
  startDate: LocalDateSchema.optional(),
  endDate: LocalDateSchema.optional(),
  busy: z.boolean().optional(),
});
export type EventOverridePatch = z.infer<typeof EventOverridePatchSchema>;

export const EventOverrideSchema = z.object({
  occurrenceKey: LocalDateSchema,
  cancelled: z.boolean(),
  patch: EventOverridePatchSchema,
});
export type EventOverride = z.infer<typeof EventOverrideSchema>;

// Base event row: recurrence rule + split lineage + overrides.
export const EventDTOSchema = z.object({
  id: IdSchema,
  spaceId: IdSchema,
  projectId: IdSchema.nullable(),
  title: DtoTitleSchema,
  notesMd: DtoStringSchema,
  allDay: z.boolean(),
  floating: z.boolean(),
  busy: z.boolean(),
  tz: TimeZoneSchema,
  startAt: EpochMsSchema.nullable(),
  endAt: EpochMsSchema.nullable(),
  startLocal: LocalDateTimeSchema.nullable(),
  endLocal: LocalDateTimeSchema.nullable(),
  startDate: LocalDateSchema.nullable(),
  endDate: LocalDateSchema.nullable(),
  recurrence: RecurrenceRuleSchema.nullable(),
  sinceYear: z.number().int().min(1).nullable(),
  sinceLabel: SinceLabelSchema.nullable(),
  remindersMode: RemindersModeSchema,
  reminders: ReminderRulesSchema,
  icsUid: DtoStringSchema.nullable(),
  seriesParentId: IdSchema.nullable(),
  overrides: z.array(EventOverrideSchema),
  createdAt: EpochMsSchema,
  updatedAt: EpochMsSchema,
  version: z.number().int().min(0),
});
export type EventDTO = z.infer<typeof EventDTOSchema>;

// Occurrence expanded at read, resolved in the viewer's TZ.
export const EventInstanceDTOSchema = z.object({
  key: DtoStringSchema,
  eventId: IdSchema,
  spaceId: IdSchema,
  projectId: IdSchema.nullable(),
  title: DtoTitleSchema,
  notesMd: DtoStringSchema,
  allDay: z.boolean(),
  floating: z.boolean(),
  busy: z.boolean(),
  startAt: EpochMsSchema,
  endAt: EpochMsSchema,
  startDate: LocalDateSchema.nullable(),
  endDate: LocalDateSchema.nullable(),
  recurring: z.boolean(),
  sinceLabel: DtoStringSchema.nullable(),
  remindersMode: RemindersModeSchema,
  reminders: ReminderRulesSchema,
  version: z.number().int().min(0),
});
export type EventInstanceDTO = z.infer<typeof EventInstanceDTOSchema>;

// Quick-add / create body minus the client-generated id.
export const EventDraftSchema = z.object({
  spaceId: IdSchema,
  projectId: IdSchema.optional(),
  title: TitleSchema,
  notesMd: NotesMdSchema.optional(),
  allDay: z.boolean().optional(),
  floating: z.boolean().optional(),
  busy: z.boolean().optional(),
  tz: TimeZoneSchema.optional(),
  startAt: EpochMsSchema.optional(),
  endAt: EpochMsSchema.optional(),
  startLocal: LocalDateTimeSchema.optional(),
  endLocal: LocalDateTimeSchema.optional(),
  startDate: LocalDateSchema.optional(),
  endDate: LocalDateSchema.optional(),
  recurrence: RecurrenceRuleSchema.optional(),
  sinceYear: z.number().int().min(1).optional(),
  sinceLabel: SinceLabelSchema.optional(),
  remindersMode: RemindersModeSchema.optional(),
  reminders: ReminderRulesSchema.optional(),
});
export type EventDraft = z.infer<typeof EventDraftSchema>;
