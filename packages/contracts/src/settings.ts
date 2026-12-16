import { z } from 'zod';
import {
  IdSchema,
  LocalTimeSchema,
  MinutesSchema,
  PrioritySchema,
  TimeZoneSchema,
  WeekdaySchema,
} from './primitives.ts';
import { ReminderRuleSchema } from './reminders.ts';

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
export const ThemeSchema = z.enum(THEMES);

export const NIGHT_RENDERS = ['collapsed', 'hidden'] as const;
export type NightRender = (typeof NIGHT_RENDERS)[number];
export const NightRenderSchema = z.enum(NIGHT_RENDERS);

export const GRANULARITIES = [5, 10, 15, 30] as const;
export type Granularity = (typeof GRANULARITIES)[number];
export const GranularitySchema: z.ZodType<Granularity> = z.union([
  z.literal(5),
  z.literal(10),
  z.literal(15),
  z.literal(30),
]);

export const VIEW_KINDS = ['day', 'week', 'month', 'agenda'] as const;
export type ViewKind = (typeof VIEW_KINDS)[number];
export const ViewKindSchema = z.enum(VIEW_KINDS);

export const DayBoundarySchema = z.object({ start: LocalTimeSchema, end: LocalTimeSchema });
export type DayBoundary = z.infer<typeof DayBoundarySchema>;

// End <= start means end is on the next calendar day.
export const BoundarySettingsSchema = z.object({
  perWeekday: z.boolean(),
  default: DayBoundarySchema,
  days: z.object({
    1: DayBoundarySchema,
    2: DayBoundarySchema,
    3: DayBoundarySchema,
    4: DayBoundarySchema,
    5: DayBoundarySchema,
    6: DayBoundarySchema,
    7: DayBoundarySchema,
  }),
});
export type BoundarySettings = z.infer<typeof BoundarySettingsSchema>;

const DEFAULT_DAY_BOUNDARY = { start: '08:00', end: '00:00' } as const;
const DEFAULT_DAYS = {
  1: DEFAULT_DAY_BOUNDARY,
  2: DEFAULT_DAY_BOUNDARY,
  3: DEFAULT_DAY_BOUNDARY,
  4: DEFAULT_DAY_BOUNDARY,
  5: DEFAULT_DAY_BOUNDARY,
  6: DEFAULT_DAY_BOUNDARY,
  7: DEFAULT_DAY_BOUNDARY,
} as const;

// Defaults: timezone 'UTC' (client sends the browser value on first /auth/me).
export const UserSettingsSchema = z.object({
  timezone: TimeZoneSchema.default('UTC'),
  hour12: z.boolean().nullable().default(null),
  weekStart: WeekdaySchema.nullable().default(null),
  resolvedLocale: z
    .object({ hour12: z.boolean().default(false), weekStart: WeekdaySchema.default(1) })
    .default({ hour12: false, weekStart: 1 }),
  theme: ThemeSchema.default('system'),
  dayBoundaries: BoundarySettingsSchema.default({
    perWeekday: false,
    default: DEFAULT_DAY_BOUNDARY,
    days: DEFAULT_DAYS,
  }),
  nightRender: NightRenderSchema.default('collapsed'),
  granularityMin: GranularitySchema.default(15),
  defaultViewDesktop: ViewKindSchema.default('week'),
  defaultViewMobile: ViewKindSchema.default('day'),
  upcomingDays: z.number().int().min(1).max(31).default(7),
  showWeekNumbers: z.boolean().default(false),
  defaultEstimateMin: MinutesSchema.default(60),
  defaultPriority: PrioritySchema.default(3),
  bufferMin: MinutesSchema.default(10),
  missedGraceMin: MinutesSchema.default(30),
  latePrefillMin: MinutesSchema.default(360),
  autoSkipAfterMin: MinutesSchema.default(1440),
  reflectionThreshold: z.number().min(0).max(1).default(0.25),
  hiddenAsBusy: z.boolean().default(true),
  learnFromHistory: z.boolean().default(true),
  learnFromRejections: z.boolean().default(true),
  learnMinWindowMin: MinutesSchema.default(30),
  learnHits: z.number().int().min(1).default(3),
  learnWeeks: z.number().int().min(1).default(4),
  breakOverlay: z.boolean().default(false),
  defaultReminders: z.array(ReminderRuleSchema).default([]),
  quietNight: z.boolean().default(true),
  onboardingDone: z.boolean().default(false),
  lastUsedSpaceId: IdSchema.nullable().default(null),
  icsAllToken: z.string().nullable().default(null),
  sidebarCollapsed: z.boolean().default(false),
  monthShowRoutines: z.boolean().default(true),
  avatarColor: z.string().default('indigo'),
});
export type UserSettings = z.infer<typeof UserSettingsSchema>;

export const DEFAULT_SETTINGS: UserSettings = UserSettingsSchema.parse({});

// PATCH body — every field optional and without defaults so absent keys are truly absent.
export const UserSettingsPatchSchema = z.object({
  timezone: TimeZoneSchema.optional(),
  hour12: z.boolean().nullable().optional(),
  weekStart: WeekdaySchema.nullable().optional(),
  resolvedLocale: z.object({ hour12: z.boolean(), weekStart: WeekdaySchema }).optional(),
  theme: ThemeSchema.optional(),
  dayBoundaries: BoundarySettingsSchema.optional(),
  nightRender: NightRenderSchema.optional(),
  granularityMin: GranularitySchema.optional(),
  defaultViewDesktop: ViewKindSchema.optional(),
  defaultViewMobile: ViewKindSchema.optional(),
  upcomingDays: z.number().int().min(1).max(31).optional(),
  showWeekNumbers: z.boolean().optional(),
  defaultEstimateMin: MinutesSchema.optional(),
  defaultPriority: PrioritySchema.optional(),
  bufferMin: MinutesSchema.optional(),
  missedGraceMin: MinutesSchema.optional(),
  latePrefillMin: MinutesSchema.optional(),
  autoSkipAfterMin: MinutesSchema.optional(),
  reflectionThreshold: z.number().min(0).max(1).optional(),
  hiddenAsBusy: z.boolean().optional(),
  learnFromHistory: z.boolean().optional(),
  learnFromRejections: z.boolean().optional(),
  learnMinWindowMin: MinutesSchema.optional(),
  learnHits: z.number().int().min(1).optional(),
  learnWeeks: z.number().int().min(1).optional(),
  breakOverlay: z.boolean().optional(),
  defaultReminders: z.array(ReminderRuleSchema).optional(),
  quietNight: z.boolean().optional(),
  onboardingDone: z.boolean().optional(),
  lastUsedSpaceId: IdSchema.nullable().optional(),
  icsAllToken: z.string().nullable().optional(),
  sidebarCollapsed: z.boolean().optional(),
  monthShowRoutines: z.boolean().optional(),
  avatarColor: z.string().optional(),
});
export type UserSettingsPatch = z.infer<typeof UserSettingsPatchSchema>;
