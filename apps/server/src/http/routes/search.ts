import type { Hono } from 'hono';
import { search as searchEp } from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { registerEndpoint } from '../registerEndpoint.ts';
import * as searchService from '../../services/search/searchService.ts';

export function registerSearch(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, searchEp, async (ctx, _c, input) => searchService.searchItems(ctx, input.query.q));
}
