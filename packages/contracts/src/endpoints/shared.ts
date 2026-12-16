import { z } from 'zod';

// LWW optimistic-concurrency field on every write body.
export const baseVersionField = { baseVersion: z.number().int().min(0).optional() } as const;
