import type { Hono } from 'hono';
import {
  createEvent as createEventEp,
  deleteEvent as deleteEventEp,
  getEvent as getEventEp,
  listEvents as listEventsEp,
  patchEvent as patchEventEp,
  restoreEvent as restoreEventEp,
} from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { registerEndpoint } from '../registerEndpoint.ts';
import * as events from '../../services/events/eventsService.ts';

const KEYS = ['event', 'calendar', 'upcoming'] as const;

export function registerEvents(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, listEventsEp, async (ctx) => events.listEvents(ctx));

  registerEndpoint(api, deps, getEventEp, async (ctx, _c, input) => events.getEvent(ctx, input.params.id));

  registerEndpoint(
    api,
    deps,
    createEventEp,
    async (ctx, _c, input) => {
      const mut = await events.createEvent(ctx, input.body, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...KEYS] },
  );

  registerEndpoint(
    api,
    deps,
    patchEventEp,
    async (ctx, _c, input) => {
      const mut = await events.patchEvent(
        ctx,
        input.params.id,
        input.body,
        input.query.scope,
        input.query.occurrence,
        input.body.baseVersion,
      );
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...KEYS] },
  );

  registerEndpoint(
    api,
    deps,
    deleteEventEp,
    async (ctx, _c, input) => events.deleteEvent(ctx, input.params.id, input.query.scope, input.query.occurrence),
    { invalidate: [...KEYS] },
  );

  registerEndpoint(
    api,
    deps,
    restoreEventEp,
    async (ctx, _c, input) => {
      const mut = await events.restoreEvent(ctx, input.params.id, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...KEYS] },
  );
}
