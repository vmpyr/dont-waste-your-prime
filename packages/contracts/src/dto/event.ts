import { z } from 'zod';
import {
  EpochMsSchema,
  IdSchema,
  LocalDateSchema,
  LocalDateTimeSchema,
  TimeZoneSchema,
} from '../primitives.ts';
import { RemindersModeSchema, SinceLabelSchema } from '../enums.ts';
import { RecurrenceRuleSchema } from '../recurrence.ts';
import { ReminderRuleSchema } from '../reminders.ts';

// Patch applied to a single occurrence.
export const EventOverridePatchSchema = z.object({
  title: z.string().optional(),
  notesMd: z.string().optional(),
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
  title: z.string(),
  notesMd: z.string(),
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
  reminders: z.array(ReminderRuleSchema),
  icsUid: z.string().nullable(),
  seriesParentId: IdSchema.nullable(),
  overrides: z.array(EventOverrideSchema),
  createdAt: EpochMsSchema,
  updatedAt: EpochMsSchema,
  version: z.number().int().min(0),
});
export type EventDTO = z.infer<typeof EventDTOSchema>;

// Occurrence expanded at read, resolved in the viewer's TZ.
export const EventInstanceDTOSchema = z.object({
  key: z.string(),
  eventId: IdSchema,
  spaceId: IdSchema,
  projectId: IdSchema.nullable(),
  title: z.string(),
  notesMd: z.string(),
  allDay: z.boolean(),
  floating: z.boolean(),
  busy: z.boolean(),
  startAt: EpochMsSchema,
  endAt: EpochMsSchema,
  startDate: LocalDateSchema.nullable(),
  endDate: LocalDateSchema.nullable(),
  recurring: z.boolean(),
  sinceLabel: z.string().nullable(),
  remindersMode: RemindersModeSchema,
  reminders: z.array(ReminderRuleSchema),
  version: z.number().int().min(0),
});
export type EventInstanceDTO = z.infer<typeof EventInstanceDTOSchema>;

// Quick-add / create body minus the client-generated id.
export const EventDraftSchema = z.object({
  spaceId: IdSchema,
  projectId: IdSchema.optional(),
  title: z.string(),
  notesMd: z.string().optional(),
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
  reminders: z.array(ReminderRuleSchema).optional(),
});
export type EventDraft = z.infer<typeof EventDraftSchema>;
