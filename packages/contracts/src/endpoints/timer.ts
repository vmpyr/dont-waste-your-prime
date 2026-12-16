import { z } from 'zod';
import { defineEndpoint, OkResponseSchema } from '../endpoint.ts';
import { baseVersionField } from './shared.ts';
import { IdSchema } from '../primitives.ts';
import { TimerStateDTOSchema } from '../dto/calendar.ts';
import { TimeEntryDTOSchema } from '../dto/task.ts';

export const getTimer = defineEndpoint({
  method: 'GET',
  path: '/timer',
  response: TimerStateDTOSchema,
  scope: 'read',
});

export const startTimer = defineEndpoint({
  method: 'POST',
  path: '/timer/start',
  body: z.object({ ...baseVersionField, taskId: IdSchema }),
  response: TimeEntryDTOSchema,
  scope: 'rw',
  description: 'Stops any other running timer first; one running per user.',
});

export const stopTimer = defineEndpoint({
  method: 'POST',
  path: '/timer/stop',
  body: z.object({ ...baseVersionField, notDone: z.boolean() }),
  response: TimeEntryDTOSchema,
  scope: 'rw',
});

export const discardTimer = defineEndpoint({
  method: 'POST',
  path: '/timer/discard',
  body: z.object({ ...baseVersionField }),
  response: OkResponseSchema,
  scope: 'rw',
});
