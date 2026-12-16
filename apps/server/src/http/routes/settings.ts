import type { Hono } from 'hono';
import {
  getSettings as getSettingsEp,
  patchSettings as patchSettingsEp,
  rotateIcsAllToken as rotateIcsAllTokenEp,
} from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { registerEndpoint } from '../registerEndpoint.ts';
import * as settings from '../../services/settings/settingsService.ts';

export function registerSettings(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, getSettingsEp, async (ctx) => settings.getSettings(ctx));

  registerEndpoint(
    api,
    deps,
    patchSettingsEp,
    async (ctx, _c, input) => {
      const mut = await settings.patchSettings(ctx, input.body, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: ['settings'] },
  );

  registerEndpoint(
    api,
    deps,
    rotateIcsAllTokenEp,
    async (ctx, _c, input) => {
      const mut = await settings.rotateIcsAllToken(ctx, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: ['settings'] },
  );
}
