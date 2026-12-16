import type { Hono } from 'hono';
import { getTargets as getTargetsEp } from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { registerEndpoint } from '../registerEndpoint.ts';
import * as spaces from '../../services/spaces/spacesService.ts';

export function registerTargets(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, getTargetsEp, async (ctx, _c, input) => spaces.getTargets(ctx, input.query.week));
}
