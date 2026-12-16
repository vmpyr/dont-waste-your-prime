import { z } from 'zod';
import { defineEndpoint } from '../endpoint.ts';
import { SearchResultSchema } from '../dto/calendar.ts';

export const search = defineEndpoint({
  method: 'GET',
  path: '/search',
  query: z.object({ q: z.string().min(1).max(200) }),
  response: SearchResultSchema,
  scope: 'read',
});
