import { z } from 'zod';
import { LocalDateSchema, LocalTimeSchema } from '../primitives.ts';
import { TaskDTOSchema, TimeEntryDTOSchema } from './task.ts';
import { EventDTOSchema, EventInstanceDTOSchema } from './event.ts';
import { BlockInstanceDTOSchema } from './block.ts';
import { UpcomingReminderDTOSchema } from './notification.ts';
import { RoutineDTOSchema } from './routine.ts';

// `GET /calendar` — hidden-space items included; the client filters.
export const CalendarResponseSchema = z.object({
  tasks: z.array(TaskDTOSchema),
  eventInstances: z.array(EventInstanceDTOSchema),
  blocks: z.array(BlockInstanceDTOSchema),
  timeEntries: z.array(TimeEntryDTOSchema),
});
export type CalendarResponse = z.infer<typeof CalendarResponseSchema>;

export const UpcomingDayDTOSchema = z.object({
  date: LocalDateSchema,
  tasks: z.array(TaskDTOSchema),
  events: z.array(EventInstanceDTOSchema),
  reminders: z.array(UpcomingReminderDTOSchema),
});
export type UpcomingDayDTO = z.infer<typeof UpcomingDayDTOSchema>;

export const UpcomingResponseSchema = z.object({ days: z.array(UpcomingDayDTOSchema) });
export type UpcomingResponse = z.infer<typeof UpcomingResponseSchema>;

// `GET /search` — palette results, max 20 items total.
export const SearchResultSchema = z.object({
  tasks: z.array(TaskDTOSchema),
  events: z.array(EventDTOSchema),
  routines: z.array(RoutineDTOSchema),
});
export type SearchResult = z.infer<typeof SearchResultSchema>;

// `POST /routines/preview` — next 10 occurrences + 6-week mini-month dates.
export const RoutinePreviewResponseSchema = z.object({
  occurrences: z
    .array(z.object({ date: LocalDateSchema, start: LocalTimeSchema, end: LocalTimeSchema }))
    .max(10),
  monthDates: z.array(LocalDateSchema).max(42),
});
export type RoutinePreviewResponse = z.infer<typeof RoutinePreviewResponseSchema>;

export const TimerStateDTOSchema = z.object({
  task: TaskDTOSchema.nullable(),
  entry: TimeEntryDTOSchema.nullable(),
});
export type TimerStateDTO = z.infer<typeof TimerStateDTOSchema>;
