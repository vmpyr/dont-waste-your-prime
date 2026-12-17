import type { Hono } from 'hono';
import { importIcs as importIcsEp, importIcsPreview as importIcsPreviewEp } from '@prime/contracts';
import { ApiError } from '@prime/contracts';
import { makeServiceCtx, type Deps } from '../../services/context.ts';
import { renderIcsFeed } from '../../services/ics/export.ts';
import { storeIcsFile, takeIcsFile } from '../../services/ics/fileStore.ts';
import { importIcsFeed, previewIcs } from '../../services/ics/import.ts';
import { icsFeedQueries } from '../../repos/icsQueries.ts';
import { registerEndpoint } from '../registerEndpoint.ts';

/** Route-specific body cap for ICS uploads (the global JSON limit is 1 MB). */
export const ICS_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

/** `/api/v1/import/ics/*` — multipart preview + import into a space. */
export function registerIcs(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, importIcsPreviewEp, async (ctx, _c, input) => {
    const body = input.body as { file?: File };
    const file = body.file;
    if (!file) throw new ApiError('validation', 'Missing file field');
    if (file.size > ICS_UPLOAD_MAX_BYTES) {
      throw new ApiError(
        'validation',
        `ICS file exceeds the ${ICS_UPLOAD_MAX_BYTES / 1024 / 1024} MB limit`,
      );
    }
    const text = await file.text();
    const preview = previewIcs(text);
    const fileId = storeIcsFile(text, ctx.userId);
    if (fileId == null) {
      throw new ApiError('rate_limited', 'Too many pending ICS imports; import or retry later');
    }
    return { fileId, count: preview.count, sample: preview.sample };
  });

  registerEndpoint(
    api,
    deps,
    importIcsEp,
    async (ctx, _c, input) => {
      const text = takeIcsFile(input.body.fileId, ctx.userId);
      if (text == null) throw new ApiError('validation', 'Uploaded file not found or expired');
      return importIcsFeed(ctx, text, input.body.spaceId);
    },
    {
      invalidate: ['calendar', 'event'],
    },
  );
}

/**
 * Public feed outside `/api/v1`: `/ics/:token.ics`. App.ts calls this after
 * mounting the API sub-app (and before the SPA static mount).
 */
export function registerIcsPublic(app: Hono, deps: Deps): void {
  app.get('/ics/:token.ics', async (c) => {
    // Hono names the whole segment (param key is "token.ics"); strip the suffix.
    const segment = c.req.param('token.ics') ?? '';
    const token = segment.endsWith('.ics') ? segment.slice(0, -4) : segment;
    const identity = await icsFeedQueries(deps.db).resolveFeedToken(token);
    // pending_deletion/disabled accounts get a plain 404.
    if (!identity || identity.status !== 'active') {
      return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
    }
    const ctx = makeServiceCtx(deps, identity.userId);
    const ics = await renderIcsFeed(ctx, { spaceId: identity.spaceId });
    return new Response(ics, {
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Cache-Control': 'private, max-age=300',
      },
    });
  });
}
