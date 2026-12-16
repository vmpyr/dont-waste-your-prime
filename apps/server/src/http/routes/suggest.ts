import type { Hono } from 'hono';
import { ApiError, rejectSuggestion, suggestTask } from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { suggestForTask } from '../../services/scheduling/context.ts';
import { rejectSuggestionForUser } from '../../services/scheduling/learn.ts';
import { registerEndpoint } from '../registerEndpoint.ts';

export function registerSuggest(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, suggestTask, async (ctx, _c, input) => {
    const task = await ctx.repos.tasks.find(input.body.taskId);
    if (!task) throw new ApiError('not_found', 'Task not found');
    return suggestForTask(ctx, task, { allowAfterDeadline: input.body.allowAfterDeadline });
  });

  // 'Never here' — persists + strengthens a learned block.
  registerEndpoint(
    api,
    deps,
    rejectSuggestion,
    async (ctx, _c, input) => {
      await rejectSuggestionForUser(ctx, {
        taskId: input.body.taskId ?? null,
        startAt: input.body.startAt,
        endAt: input.body.endAt,
      });
      return { ok: true };
    },
    { invalidate: ['blocks', 'calendar'] },
  );
}
