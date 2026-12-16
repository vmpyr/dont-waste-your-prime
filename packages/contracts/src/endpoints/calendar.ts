import { z } from 'zod';
import { defineEndpoint } from '../endpoint.ts';
import { LocalDateSchema } from '../primitives.ts';
import { CalendarResponseSchema, UpcomingResponseSchema } from '../dto/calendar.ts';

// Range is inclusive dates; max 62 calendar days.
export const getCalendar = defineEndpoint({
  method: 'GET',
  path: '/calendar',
  query: z
    .object({ from: LocalDateSchema, to: LocalDateSchema })
    .refine(({ from, to }) => {
      const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
      return days >= 0 && days <= 61;
    }, 'calendar range must be 1..62 days'),
  response: CalendarResponseSchema,
  scope: 'read',
});

export const getUpcoming = defineEndpoint({
  method: 'GET',
  path: '/upcoming',
  query: z.object({ days: z.coerce.number().int().min(1).max(31).default(7) }),
  response: UpcomingResponseSchema,
  scope: 'read',
});
