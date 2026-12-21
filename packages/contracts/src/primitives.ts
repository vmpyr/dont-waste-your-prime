import { z } from 'zod';
import { uuidv7 } from 'uuidv7';

// UUIDv7 (RFC 4122, time-ordered) — client-generated for creates.
export type Id = string;
export const IdSchema = z.string().uuid();

export function newId(): Id {
  return uuidv7();
}

// ---- input length budgets (DoS guards; also enforced by the global body limit) ----
export const MAX_TITLE = 500;
export const MAX_NOTES = 100_000;
export const MAX_STRING = 2000;
export const MAX_ID_STRING = 200;
export const TitleSchema = z.string().min(1).max(MAX_TITLE);
export const NotesMdSchema = z.string().max(MAX_NOTES);
export const StringSchema = z.string().max(MAX_STRING);
/** Lenient variants for response DTOs (server output, not attacker-controlled lengths). */
export const DtoTitleSchema = z.string().max(MAX_TITLE);
export const DtoNotesMdSchema = z.string().max(MAX_NOTES);
export const DtoStringSchema = z.string().max(MAX_STRING);

// Epoch milliseconds UTC — API instants are numbers, not ISO strings.
export type EpochMs = number;
export const EpochMsSchema = z.number().int().min(0);

export type LocalDate = string;
const LOCAL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Real calendar date (rejects 2026-13-45, 2026-02-30); gregorian proleptic. */
export const LocalDateSchema = z
  .string()
  .regex(LOCAL_DATE_RE, 'LocalDate YYYY-MM-DD')
  .refine((s) => {
    try {
      Temporal.PlainDate.from(s);
      return true;
    } catch {
      return false;
    }
  }, 'not a real calendar date');

// Wall-clock time 'HH:MM', minutes precision.
export type LocalTime = string;
export const LocalTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'LocalTime HH:MM');

// Floating local datetime 'YYYY-MM-DDTHH:MM'.
export type LocalDateTime = string;
export const LocalDateTimeSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/, 'LocalDateTime YYYY-MM-DDTHH:MM');

export type Minutes = number;
export const MinutesSchema = z.number().int().min(0);

export type TimeZone = string;
let timeZoneSet: ReadonlySet<string> | null = null;
const timeZoneCache = new Map<string, boolean>();
function isIanaTimeZone(tz: string): boolean {
  const cached = timeZoneCache.get(tz);
  if (cached != null) return cached;
  let ok: boolean;
  try {
    // Intl.supportedValuesOf misses aliases/UTC that Temporal still accepts, so
    // treat any Temporal-recognized zone as valid (invalid strings throw).
    if (typeof Intl !== 'undefined' && typeof Intl.supportedValuesOf === 'function') {
      timeZoneSet ??= new Set(Intl.supportedValuesOf('timeZone'));
      ok = timeZoneSet.has(tz);
    } else {
      ok = false;
    }
    if (!ok) {
      Temporal.ZonedDateTime.from({
        timeZone: tz,
        year: 2000,
        month: 1,
        day: 1,
      } as Temporal.ZonedDateTimeLike);
      ok = true;
    }
  } catch {
    ok = false;
  }
  if (timeZoneCache.size < 2000) timeZoneCache.set(tz, ok);
  return ok;
}
export const TimeZoneSchema = z
  .string()
  .min(1)
  .max(MAX_STRING)
  .refine(isIanaTimeZone, 'invalid IANA timezone');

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

// Space palette: 12 presets plus custom #RRGGBB hex colors.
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
export type PresetPaletteColor = (typeof PALETTE_COLORS)[number];
export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
export type HexColor = `#${string}`;
export const HexColorSchema = z
  .string()
  .regex(HEX_COLOR_RE, 'Hex color #RRGGBB') as z.ZodType<HexColor>;
export type PaletteColor = PresetPaletteColor | HexColor;
export const PaletteColorSchema: z.ZodType<PaletteColor> = z.union([
  z.enum(PALETTE_COLORS),
  HexColorSchema,
]);

export type IconName = string;
export const IconNameSchema = z.string().min(1).max(100);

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
