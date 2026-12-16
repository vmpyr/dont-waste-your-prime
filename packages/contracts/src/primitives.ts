import { z } from 'zod';
import { uuidv7 } from 'uuidv7';

// UUIDv7 (RFC 4122, time-ordered) — client-generated for creates.
export type Id = string;
export const IdSchema = z.string().uuid();

export function newId(): Id {
  return uuidv7();
}

// Epoch milliseconds UTC — API instants are numbers, not ISO strings.
export type EpochMs = number;
export const EpochMsSchema = z.number().int().min(0);

export type LocalDate = string;
export const LocalDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'LocalDate YYYY-MM-DD');

// Wall-clock time 'HH:MM', minutes precision.
export type LocalTime = string;
export const LocalTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'LocalTime HH:MM');

// Floating local datetime 'YYYY-MM-DDTHH:MM'.
export type LocalDateTime = string;
export const LocalDateTimeSchema = z.string().regex(
  /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/,
  'LocalDateTime YYYY-MM-DDTHH:MM',
);

export type Minutes = number;
export const MinutesSchema = z.number().int().min(0);

export type TimeZone = string;
export const TimeZoneSchema = z.string().min(1);

export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export const WeekdaySchema: z.ZodType<Weekday> = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
]);

// Space palette.
export const PALETTE_COLORS = [
  'red',
  'orange',
  'amber',
  'lime',
  'green',
  'teal',
  'cyan',
  'blue',
  'indigo',
  'violet',
  'pink',
  'graphite',
] as const;
export type PaletteColor = (typeof PALETTE_COLORS)[number];
export const PaletteColorSchema = z.enum(PALETTE_COLORS);

export type IconName = string;
export const IconNameSchema = z.string();

export const PRIORITIES = [1, 2, 3, 4] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PrioritySchema: z.ZodType<Priority> = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);

export type Interval = { from: EpochMs; to: EpochMs };
export const IntervalSchema = z.object({ from: EpochMsSchema, to: EpochMsSchema });
