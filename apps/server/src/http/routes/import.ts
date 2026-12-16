import type { Hono } from 'hono';
import { importJson as importJsonEp, importJsonPreview as importJsonPreviewEp } from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { importJson, previewJson } from '../../services/dataio/importJson.ts';
import { registerEndpoint } from '../registerEndpoint.ts';

export function registerImport(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, importJsonPreviewEp, async (_ctx, _c, input) => ({
    counts: previewJson(input.body.data),
  }));

  registerEndpoint(api, deps, importJsonEp, async (ctx, _c, input) => ({
    imported: await importJson(ctx, input.body.data, input.query.mode ?? 'merge'),
  }), {
    invalidate: [
      'spaces',
      'calendar',
      'tasks',
      'event',
      'routines',
      'reports',
      'report',
      'blocks',
      'settings',
    ],
  });
}
