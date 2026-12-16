import type { Hono } from 'hono';
import { getCalendar as getCalendarEp, getUpcoming as getUpcomingEp } from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { registerEndpoint } from '../registerEndpoint.ts';
import * as calendar from '../../services/calendar/calendarService.ts';

export function registerCalendar(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, getCalendarEp, async (ctx, _c, input) =>
    calendar.getCalendar(ctx, input.query.from, input.query.to),
  );

  registerEndpoint(api, deps, getUpcomingEp, async (ctx, _c, input) => calendar.getUpcoming(ctx, input.query.days));
}
