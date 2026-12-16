import type { Hono } from 'hono';
import { getSchedulingContext } from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import {
  buildOverallProductivity,
  collectBlocks,
  collectBusy,
  collectRejections,
} from '../../services/scheduling/context.ts';
import { registerEndpoint } from '../registerEndpoint.ts';

export function registerSchedulingContext(api: Hono, deps: Deps): void {
  // Drag-hint input for the client worker.
  registerEndpoint(api, deps, getSchedulingContext, async (ctx, _c, input) => {
    const settings = await ctx.repos.settings.get();
    const tz = settings.timezone;
    const range = { from: input.query.from, to: input.query.to };
    const [busy, { hardBlocks, softBlocks }, productivity, rejections] = await Promise.all([
      collectBusy(ctx, range, settings),
      collectBlocks(ctx, range, tz, settings),
      buildOverallProductivity(ctx, ctx.clock.now(), tz, settings),
      collectRejections(ctx, range),
    ]);
    return {
      from: range.from,
      to: range.to,
      busy,
      hardBlocks,
      softBlocks,
      productivity,
      rejections,
      settings: {
        timezone: settings.timezone,
        dayBoundaries: settings.dayBoundaries,
        granularityMin: settings.granularityMin,
        bufferMin: settings.bufferMin,
        hiddenAsBusy: settings.hiddenAsBusy,
      },
    };
  });
}
