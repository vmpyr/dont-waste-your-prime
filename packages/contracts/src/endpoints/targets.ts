import { z } from 'zod';
import { defineEndpoint } from '../endpoint.ts';
import { LocalDateSchema } from '../primitives.ts';
import { TargetDTOSchema } from '../dto/space.ts';

export const getTargets = defineEndpoint({
  method: 'GET',
  path: '/targets',
  query: z.object({ week: LocalDateSchema }),
  response: TargetDTOSchema,
  scope: 'read',
});
