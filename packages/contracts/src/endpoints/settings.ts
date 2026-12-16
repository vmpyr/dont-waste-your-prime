import { z } from 'zod';
import { defineEndpoint } from '../endpoint.ts';
import { baseVersionField } from './shared.ts';
import { UserSettingsPatchSchema, UserSettingsSchema } from '../settings.ts';

export const getSettings = defineEndpoint({
  method: 'GET',
  path: '/settings',
  response: UserSettingsSchema,
  scope: 'read',
});

export const patchSettings = defineEndpoint({
  method: 'PATCH',
  path: '/settings',
  body: z.object({ ...baseVersionField, ...UserSettingsPatchSchema.shape }),
  response: UserSettingsSchema,
  scope: 'rw',
});

export const rotateIcsAllToken = defineEndpoint({
  method: 'POST',
  path: '/settings/ics-all-token/rotate',
  body: z.object({ ...baseVersionField }),
  response: z.object({ icsToken: z.string() }),
  scope: 'rw',
});
