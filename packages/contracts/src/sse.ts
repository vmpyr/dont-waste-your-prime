import { z } from 'zod';
import { EpochMsSchema, IdSchema } from './primitives.ts';
import { QueryKeyRootSchema } from './enums.ts';
import { NotificationDTOSchema } from './dto/notification.ts';

// `event: invalidate` — keys are query-key roots; ids scope the invalidation.
export const InvalidateEventSchema = z.object({
  type: z.literal('invalidate'),
  keys: z.array(QueryKeyRootSchema),
  ids: z.array(IdSchema).optional(),
  origin: z.string().optional(),
});
export type InvalidateEvent = z.infer<typeof InvalidateEventSchema>;

// `event: timer` — sent on timer start/stop; null taskId = stopped.
export const TimerEventSchema = z.object({
  type: z.literal('timer'),
  taskId: IdSchema.nullable(),
  startAt: EpochMsSchema.nullable(),
});
export type TimerEvent = z.infer<typeof TimerEventSchema>;

export const NotificationEventSchema = z.object({
  type: z.literal('notification'),
  notification: NotificationDTOSchema,
});
export type NotificationEvent = z.infer<typeof NotificationEventSchema>;

export const SseEventSchema = z.discriminatedUnion('type', [
  InvalidateEventSchema,
  TimerEventSchema,
  NotificationEventSchema,
]);
export type SseEvent = z.infer<typeof SseEventSchema>;
