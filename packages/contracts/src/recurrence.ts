import { z } from 'zod';
import type { LocalDate, LocalTime } from './primitives.ts';
import { LocalDateSchema, LocalTimeSchema, WeekdaySchema } from './primitives.ts';

export const MAX_RECURRENCE_INTERVAL = 366;
export const MAX_RECURRENCE_ROWS = 7;
export const MAX_SLOTS_PER_ROW = 24;
export const MAX_RECURRENCE_EXCEPTIONS = 1000;
export const MAX_ENDS_AFTER_COUNT = 10_000;
export const MIN_RECURRENCE_STARTS_ON: LocalDate = '1970-01-01';
export const MAX_RECURRENCE_STARTS_ON: LocalDate = '2200-12-31';

export type Slot = { start: LocalTime; end: LocalTime };
export const SlotSchema = z.object({ start: LocalTimeSchema, end: LocalTimeSchema });

export type Ends =
  { type: 'never' } | { type: 'on'; date: LocalDate } | { type: 'after'; count: number };
export const EndsSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('never') }),
  z.object({ type: z.literal('on'), date: LocalDateSchema }),
  z.object({ type: z.literal('after'), count: z.number().int().min(1).max(MAX_ENDS_AFTER_COUNT) }),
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
  slots: z.array(SlotSchema).max(MAX_SLOTS_PER_ROW),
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

export const YearlySchema = z.object({
  month: z.number().int().min(1).max(12),
  day: z.number().int().min(1).max(31),
});
export type Yearly = z.infer<typeof YearlySchema>;

/** Days per month (Feb = 29 so leap-day yearly/monthly rules stay valid). */
const DAYS_IN_MONTH = [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
function monthHasDay(month: number, day: number): boolean {
  return day >= 1 && day <= (DAYS_IN_MONTH[month] ?? 0);
}

// Shared by events and fixed routines.
export const RecurrenceRuleSchema = z
  .object({
    preset: z.enum(RECURRENCE_PRESETS),
    freq: z.enum(RECURRENCE_FREQS),
    interval: z.number().int().min(1).max(MAX_RECURRENCE_INTERVAL),
    rows: z.array(RecurrenceRowSchema).max(MAX_RECURRENCE_ROWS).optional(),
    monthly: MonthlySchema.optional(),
    yearly: YearlySchema.optional(),
    slots: z.array(SlotSchema).max(MAX_SLOTS_PER_ROW).optional(),
    startsOn: LocalDateSchema,
    ends: EndsSchema,
    exceptions: z.array(LocalDateSchema).max(MAX_RECURRENCE_EXCEPTIONS),
  })
  .superRefine((rule, ctx) => {
    if (rule.startsOn < MIN_RECURRENCE_STARTS_ON || rule.startsOn > MAX_RECURRENCE_STARTS_ON) {
      ctx.addIssue({
        code: 'custom',
        path: ['startsOn'],
        message: `startsOn must be between ${MIN_RECURRENCE_STARTS_ON} and ${MAX_RECURRENCE_STARTS_ON}`,
      });
    }
    if (rule.freq === 'weekly' && (rule.rows == null || rule.rows.length === 0)) {
      ctx.addIssue({
        code: 'custom',
        path: ['rows'],
        message: 'weekly rules need at least one row with a weekday',
      });
    }
    if (rule.freq === 'monthly' && rule.monthly == null) {
      ctx.addIssue({
        code: 'custom',
        path: ['monthly'],
        message: 'monthly rules need a monthly pattern',
      });
    }
    if (rule.freq === 'yearly' && rule.yearly == null) {
      ctx.addIssue({
        code: 'custom',
        path: ['yearly'],
        message: 'yearly rules need a yearly pattern',
      });
    }
    if (
      rule.freq === 'yearly' &&
      rule.yearly != null &&
      !monthHasDay(rule.yearly.month, rule.yearly.day)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['yearly'],
        message: 'yearly month/day must exist in some year',
      });
    }
    if (rule.freq === 'monthly' && rule.monthly?.mode === 'day') {
      const m = rule.monthly;
      // interval % 12 === 0 revisits only the startsOn month; if that month can
      // never hold the day the rule can never produce a candidate (infinite loop).
      if (rule.interval % 12 === 0 && !monthHasDay(Number(rule.startsOn.slice(5, 7)), m.day)) {
        ctx.addIssue({
          code: 'custom',
          path: ['monthly', 'day'],
          message: 'monthly day never exists in the startsOn month for this interval',
        });
      }
    }
  });
export type RecurrenceRule = z.infer<typeof RecurrenceRuleSchema>;

export const MAX_FLEXIBLE_COUNT = 50;
export const MAX_FLEXIBLE_WINDOWS = 21;
export const MAX_FLEXIBLE_DURATION_MIN = 1440;
export const FlexibleRuleSchema = z.object({
  count: z.number().int().min(1).max(MAX_FLEXIBLE_COUNT),
  period: z.enum(['day', 'week', 'month']),
  durationMin: z.number().int().min(1).max(MAX_FLEXIBLE_DURATION_MIN),
  windows: z
    .array(
      z.object({
        weekdays: z.array(WeekdaySchema).min(1),
        start: LocalTimeSchema,
        end: LocalTimeSchema,
      }),
    )
    .max(MAX_FLEXIBLE_WINDOWS),
  minGapDays: z.number().int().min(0).max(366),
  startsOn: LocalDateSchema,
  ends: EndsSchema,
});
export type FlexibleRule = z.infer<typeof FlexibleRuleSchema>;

export const MAX_SCHEDULE_SEGMENTS = 100;
// Routine edits append segments with effectiveFrom.
export const ScheduleSegmentSchema = z.discriminatedUnion('mode', [
  z.object({
    effectiveFrom: LocalDateSchema,
    mode: z.literal('fixed'),
    rule: RecurrenceRuleSchema,
  }),
  z.object({
    effectiveFrom: LocalDateSchema,
    mode: z.literal('flexible'),
    rule: FlexibleRuleSchema,
  }),
]);
export type ScheduleSegment = z.infer<typeof ScheduleSegmentSchema>;
