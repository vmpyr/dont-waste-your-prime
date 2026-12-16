import { z } from 'zod';
import type { LocalDate, LocalTime } from './primitives.ts';
import { LocalDateSchema, LocalTimeSchema, WeekdaySchema } from './primitives.ts';

export type Slot = { start: LocalTime; end: LocalTime };
export const SlotSchema = z.object({ start: LocalTimeSchema, end: LocalTimeSchema });

export type Ends = { type: 'never' } | { type: 'on'; date: LocalDate } | { type: 'after'; count: number };
export const EndsSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('never') }),
  z.object({ type: z.literal('on'), date: LocalDateSchema }),
  z.object({ type: z.literal('after'), count: z.number().int().min(1) }),
]);

export const RECURRENCE_PRESETS = [
  'daily',
  'weekdays',
  'weekly',
  'every_n_days',
  'monthly_day',
  'monthly_nth',
  'yearly',
  'advanced',
] as const;
export type RecurrencePreset = (typeof RECURRENCE_PRESETS)[number];

export const RECURRENCE_FREQS = ['daily', 'weekly', 'monthly', 'yearly'] as const;
export type RecurrenceFreq = (typeof RECURRENCE_FREQS)[number];

// freq=weekly rows; events use slots: [].
export const RecurrenceRowSchema = z.object({
  weekdays: z.array(WeekdaySchema).min(1),
  slots: z.array(SlotSchema),
});
export type RecurrenceRow = z.infer<typeof RecurrenceRowSchema>;

export const MonthlySchema = z.union([
  z.object({ mode: z.literal('day'), day: z.number().int().min(1).max(31) }),
  z.object({
    mode: z.literal('nth'),
    nth: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(-1)]),
    weekday: WeekdaySchema,
  }),
]);
export type Monthly = z.infer<typeof MonthlySchema>;

export const YearlySchema = z.object({ month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31) });
export type Yearly = z.infer<typeof YearlySchema>;

// Shared by events and fixed routines.
export const RecurrenceRuleSchema = z.object({
  preset: z.enum(RECURRENCE_PRESETS),
  freq: z.enum(RECURRENCE_FREQS),
  interval: z.number().int().min(1),
  rows: z.array(RecurrenceRowSchema).optional(),
  monthly: MonthlySchema.optional(),
  yearly: YearlySchema.optional(),
  slots: z.array(SlotSchema).optional(),
  startsOn: LocalDateSchema,
  ends: EndsSchema,
  exceptions: z.array(LocalDateSchema),
});
export type RecurrenceRule = z.infer<typeof RecurrenceRuleSchema>;

export const FlexibleRuleSchema = z.object({
  count: z.number().int().min(1),
  period: z.enum(['day', 'week', 'month']),
  durationMin: z.number().int().min(1),
  windows: z.array(
    z.object({ weekdays: z.array(WeekdaySchema).min(1), start: LocalTimeSchema, end: LocalTimeSchema }),
  ),
  minGapDays: z.number().int().min(0),
  startsOn: LocalDateSchema,
  ends: EndsSchema,
});
export type FlexibleRule = z.infer<typeof FlexibleRuleSchema>;

// Routine edits append segments with effectiveFrom.
export const ScheduleSegmentSchema = z.discriminatedUnion('mode', [
  z.object({ effectiveFrom: LocalDateSchema, mode: z.literal('fixed'), rule: RecurrenceRuleSchema }),
  z.object({ effectiveFrom: LocalDateSchema, mode: z.literal('flexible'), rule: FlexibleRuleSchema }),
]);
export type ScheduleSegment = z.infer<typeof ScheduleSegmentSchema>;
