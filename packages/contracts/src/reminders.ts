import { z } from 'zod';
import type { Id } from './primitives.ts';
import { IdSchema, LocalTimeSchema, MAX_ID_STRING, MAX_STRING } from './primitives.ts';

export const MAX_REMINDERS = 20;
export const MAX_REMINDER_OFFSET_MIN = 100_000;

// offsetMin for timed anchors, daysBefore+at for all-day/date anchors.
export const ReminderRuleSchema = z
  .object({
    id: z.string().max(MAX_ID_STRING),
    anchor: z.enum(['start', 'deadline']),
    offsetMin: z.number().int().min(0).max(MAX_REMINDER_OFFSET_MIN).optional(),
    daysBefore: z.number().int().min(0).max(366).optional(),
    at: LocalTimeSchema.optional(),
    channels: z.union([z.literal('all'), z.array(z.string().max(MAX_STRING)).max(MAX_REMINDERS)]),
    allowAtNight: z.boolean(),
  })
  .refine((rule) => (rule.offsetMin != null) !== (rule.daysBefore != null), {
    message: 'exactly one of offsetMin (timed) or daysBefore+at (all-day) must be set',
  });
export type ReminderRule = z.infer<typeof ReminderRuleSchema>;

/** Reminder arrays at every call site (spaces, tasks, events, routines). */
export const ReminderRulesSchema = z.array(ReminderRuleSchema).max(MAX_REMINDERS);

// The hook both sides rely on: `reminders.recomputeFor(item)`.
export type ReminderItemRef = { kind: 'task' | 'event'; id: Id };
export const ReminderItemRefSchema = z.object({ kind: z.enum(['task', 'event']), id: IdSchema });
export type ReminderTarget = ReminderItemRef;
