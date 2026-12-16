import type { Hono } from 'hono';
import { createToken as createTokenEp, deleteToken as deleteTokenEp, listTokens as listTokensEp } from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import * as tokens from '../../services/tokens/tokenService.ts';
import { registerEndpoint } from '../registerEndpoint.ts';

export function registerTokens(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, listTokensEp, async (ctx) => tokens.listTokens(ctx), {
    invalidate: ['tokens'],
  });

  registerEndpoint(api, deps, createTokenEp, async (ctx, _c, input) => ({
    token: await tokens.createToken(ctx, input.body.name, input.body.scope),
  }), {
    invalidate: ['tokens'],
  });

  registerEndpoint(api, deps, deleteTokenEp, async (ctx, _c, input) => {
    await tokens.deleteToken(ctx, input.params.id);
    return { ok: true as const };
  }, {
    invalidate: ['tokens'],
  });
}
