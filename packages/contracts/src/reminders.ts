import { z } from 'zod';
import type { Id } from './primitives.ts';
import { IdSchema, LocalTimeSchema } from './primitives.ts';

// offsetMin for timed anchors, daysBefore+at for all-day/date anchors.
export const ReminderRuleSchema = z
  .object({
    id: z.string(),
    anchor: z.enum(['start', 'deadline']),
    offsetMin: z.number().int().min(0).optional(),
    daysBefore: z.number().int().min(0).optional(),
    at: LocalTimeSchema.optional(),
    channels: z.union([z.literal('all'), z.array(z.string())]),
    allowAtNight: z.boolean(),
  })
  .refine((rule) => (rule.offsetMin != null) !== (rule.daysBefore != null), {
    message: 'exactly one of offsetMin (timed) or daysBefore+at (all-day) must be set',
  });
export type ReminderRule = z.infer<typeof ReminderRuleSchema>;

// The hook both sides rely on: `reminders.recomputeFor(item)`.
export type ReminderItemRef = { kind: 'task' | 'event'; id: Id };
export const ReminderItemRefSchema = z.object({ kind: z.enum(['task', 'event']), id: IdSchema });
export type ReminderTarget = ReminderItemRef;
