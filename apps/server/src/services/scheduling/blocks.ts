import { ApiError, type BlockDTO, type Weekday } from '@prime/contracts';
import type { ServiceCtx } from '../context.ts';
import { toBlockDTO } from './dto.ts';
import { runLearnBreaksForUser } from './learn.ts';

export interface BlockCreateInput {
  id: string;
  name: string;
  weekdays: Weekday[];
  start: string;
  end: string;
  suppressed?: boolean;
}

export interface BlockPatchInput {
  name?: string;
  weekdays?: Weekday[];
  start?: string;
  end?: string;
  suppressed?: boolean;
}

/** Explicit block create; re-insert of a known client id returns it unchanged. */
export async function createBlock(ctx: ServiceCtx, input: BlockCreateInput): Promise<BlockDTO> {
  const existing = await ctx.repos.blocks.find(input.id);
  if (existing) return toBlockDTO(existing);
  const block = await ctx.repos.blocks.insert({
    id: input.id,
    kind: 'explicit',
    name: input.name,
    weekdays: input.weekdays,
    start: input.start,
    end: input.end,
    source: 'manual',
    suppressed: input.suppressed ?? false,
  });
  return toBlockDTO(block);
}

export async function patchBlock(ctx: ServiceCtx, id: string, patch: BlockPatchInput): Promise<BlockDTO> {
  if (!(await ctx.repos.blocks.find(id))) throw new ApiError('not_found', 'Block not found');
  const updated = await ctx.repos.blocks.update(id, patch);
  if (!updated) throw new ApiError('not_found', 'Block not found');
  return toBlockDTO(updated);
}

export async function deleteBlock(ctx: ServiceCtx, id: string): Promise<void> {
  if (!(await ctx.repos.blocks.find(id))) throw new ApiError('not_found', 'Block not found');
  await ctx.repos.blocks.remove(id);
}

/** Confirmed learned block becomes explicit (confidence cleared). */
export async function confirmBlock(ctx: ServiceCtx, id: string): Promise<BlockDTO> {
  if (!(await ctx.repos.blocks.find(id))) throw new ApiError('not_found', 'Block not found');
  const updated = await ctx.repos.blocks.update(id, { kind: 'explicit', confidence: null });
  if (!updated) throw new ApiError('not_found', 'Block not found');
  return toBlockDTO(updated);
}

/** Reset learning: delete every learned block (incl. suppressed). */
export async function resetLearnedBlocks(ctx: ServiceCtx): Promise<void> {
  await ctx.repos.blocks.resetLearned();
}

/** Run learning now (respects learnFromHistory + learn settings). */
export async function recomputeLearnedBlocks(ctx: ServiceCtx): Promise<void> {
  await runLearnBreaksForUser(ctx);
}
