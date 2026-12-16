import type { Hono } from 'hono';
import { exportData as exportDataEp } from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { exportJson } from '../../services/dataio/exportJson.ts';
import { registerEndpoint } from '../registerEndpoint.ts';

export function registerExport(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, exportDataEp, async (ctx) => exportJson(ctx));
}
