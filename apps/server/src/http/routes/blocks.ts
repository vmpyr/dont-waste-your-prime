import type { Hono } from 'hono';
import {
  confirmBlock as confirmBlockEndpoint,
  createBlock as createBlockEndpoint,
  deleteBlock as deleteBlockEndpoint,
  listBlocks,
  patchBlock as patchBlockEndpoint,
  recomputeLearnedBlocks as recomputeLearnedBlocksEndpoint,
  resetLearnedBlocks as resetLearnedBlocksEndpoint,
} from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import {
  confirmBlock,
  createBlock,
  deleteBlock,
  patchBlock,
  recomputeLearnedBlocks,
  resetLearnedBlocks,
} from '../../services/scheduling/blocks.ts';
import { toBlockDTO } from '../../services/scheduling/dto.ts';
import { registerEndpoint } from '../registerEndpoint.ts';

export function registerBlocks(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, listBlocks, async (ctx) => {
    const blocks = await ctx.repos.blocks.list();
    return blocks.map(toBlockDTO);
  });

  registerEndpoint(
    api,
    deps,
    createBlockEndpoint,
    async (ctx, _c, input) => createBlock(ctx, input.body),
    { invalidate: ['blocks', 'calendar'] },
  );

  registerEndpoint(
    api,
    deps,
    patchBlockEndpoint,
    async (ctx, _c, input) => patchBlock(ctx, input.params.id, input.body),
    { invalidate: ['blocks', 'calendar'] },
  );

  registerEndpoint(
    api,
    deps,
    deleteBlockEndpoint,
    async (ctx, _c, input) => {
      await deleteBlock(ctx, input.params.id);
      return { ok: true };
    },
    { invalidate: ['blocks', 'calendar'] },
  );

  registerEndpoint(
    api,
    deps,
    confirmBlockEndpoint,
    async (ctx, _c, input) => confirmBlock(ctx, input.params.id),
    { invalidate: ['blocks', 'calendar'] },
  );

  registerEndpoint(
    api,
    deps,
    resetLearnedBlocksEndpoint,
    async (ctx) => {
      await resetLearnedBlocks(ctx);
      return { ok: true };
    },
    { invalidate: ['blocks', 'calendar'] },
  );

  registerEndpoint(
    api,
    deps,
    recomputeLearnedBlocksEndpoint,
    async (ctx) => {
      await recomputeLearnedBlocks(ctx);
      return { ok: true };
    },
    { invalidate: ['blocks', 'calendar'] },
  );
}
