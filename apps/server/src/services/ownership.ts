import { ApiError, type ReminderRule } from '@prime/contracts';
import type { ServiceCtx } from './context.ts';

/**
 * Ownership checks for foreign-key ids that arrive in request bodies. The
 * database FKs reference the parent's global id only, so a scoped lookup is the
 * only thing that stops cross-tenant references (an existence oracle, cascaded
 * deletes, leaked joins). Every missing/foreign id surfaces as a plain 404.
 */
export type OwnedKind = 'space' | 'project' | 'routine' | 'task' | 'channel';

export async function assertOwned(ctx: ServiceCtx, kind: OwnedKind, id: string): Promise<void> {
  const owned = await findOwned(ctx, kind, id);
  if (!owned) throw notFound(kind);
}

/** Channel ids referenced by reminder rules; `'all'` needs no checks. */
export function channelsFromReminders(reminders: ReminderRule[] | undefined): string[] | undefined {
  if (!reminders || reminders.length === 0) return undefined;
  const ids = reminders.flatMap((r) => (r.channels === 'all' ? [] : r.channels));
  return ids.length > 0 ? ids : undefined;
}

export interface OwnedRefs {
  spaceId?: string | null;
  projectId?: string | null;
  routineId?: string | null;
  taskId?: string | null;
  /** Channel ids from reminder rules (must be the user's own channels). */
  channels?: string[];
}

/**
 * Validate every owner-scoped reference in a create/patch body before any row
 * is written. `spaceForProject` is the item's current space when the body does
 * not carry a `spaceId` (patch flows) — a project must live in the given/current
 * space, not just in the user's account.
 */
export async function assertOwnedRefs(
  ctx: ServiceCtx,
  refs: OwnedRefs,
  spaceForProject?: string | null,
): Promise<void> {
  const { spaceId, projectId, routineId, taskId, channels } = refs;
  if (spaceId != null) await assertOwned(ctx, 'space', spaceId);
  if (projectId != null) {
    await assertOwned(ctx, 'project', projectId);
    const project = await ctx.repos.spaces.projects().find(projectId);
    const container = spaceId ?? spaceForProject ?? null;
    if (project && container != null && project.spaceId !== container) {
      throw notFound('project');
    }
  }
  if (routineId != null) await assertOwned(ctx, 'routine', routineId);
  if (taskId != null) await assertOwned(ctx, 'task', taskId);
  if (channels && channels.length > 0) {
    for (const id of channels) await assertOwned(ctx, 'channel', id);
  }
}

async function findOwned(ctx: ServiceCtx, kind: OwnedKind, id: string): Promise<boolean> {
  const r = ctx.repos;
  switch (kind) {
    case 'space':
      return (await r.spaces.find(id)) != null;
    case 'project':
      return (await r.spaces.projects().find(id)) != null;
    case 'routine':
      return (await r.routines.find(id)) != null;
    case 'task':
      return (await r.tasks.find(id)) != null;
    case 'channel':
      return (await r.notificationChannels.find(id)) != null;
  }
}

function notFound(kind: OwnedKind): ApiError {
  return new ApiError('not_found', `${kind} not found`);
}
