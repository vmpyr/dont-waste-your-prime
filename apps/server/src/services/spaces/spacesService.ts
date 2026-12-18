import {
  ApiError,
  type ProjectDTO,
  type ProjectTarget,
  type SpaceDTO,
  type SpaceTarget,
  type TargetDTO,
} from '@prime/contracts';
import { addDays, dayStartInstant, targets, weekdayOf } from '@prime/core';
import { repos } from '../../repos/index.ts';
import type { ProjectDomain, ProjectInsert, ProjectPatch, SpaceDomain, SpaceInsert, SpacePatch } from '../../repos/spaces.ts';
import type { ServiceCtx } from '../context.ts';
import { registerUserCreatedHook } from '../hooks/index.ts';
import { lww, type Mut } from '../mut.ts';
import { assertOwnedRefs, channelsFromReminders } from '../ownership.ts';
import { randomToken } from '../../crypto/tokens.ts';

// Starter data on signup: one Personal calendar space (lazy, idempotent).
registerUserCreatedHook(async (ctx) => {
  await ensureStarterSpace(ctx);
});

export async function ensureStarterSpace(ctx: ServiceCtx): Promise<void> {
  const spaces = await ctx.repos.spaces.list();
  if (spaces.length > 0) return;
  await ctx.repos.spaces.insert({
    kind: 'calendar',
    name: 'Personal',
    color: 'indigo',
    icon: 'inbox',
    visible: true,
    sortOrder: 0,
  });
}

export async function listSpaces(ctx: ServiceCtx, archived: number | undefined): Promise<SpaceDTO[]> {
  await ensureStarterSpace(ctx);
  const rows = await ctx.repos.spaces.listWithProjects();
  const showArchived = archived === 1;
  const out: SpaceDTO[] = [];
  for (const { space, projects } of rows) {
    const isArchived = space.archivedAt != null;
    if (showArchived !== isArchived) continue;
    out.push(spaceToDto(space, projects));
  }
  return out;
}

export async function createSpace(
  ctx: ServiceCtx,
  body: SpaceInsert & { id: string },
  baseVersion: number | undefined,
): Promise<Mut<SpaceDTO>> {
  await assertOwnedRefs(ctx, { channels: channelsFromReminders(body.defaultReminders) });
  const space = await ctx.repos.spaces.insert({ ...body, id: body.id });
  const projects = await ctx.repos.spaces.projects().list(space.id);
  return lww(baseVersion, 0, spaceToDto(space, projects));
}

export async function patchSpace(
  ctx: ServiceCtx,
  id: string,
  patch: SpacePatch,
  baseVersion: number | undefined,
): Promise<Mut<SpaceDTO>> {
  const space = await loadSpaceOr404(ctx, id);
  await assertOwnedRefs(ctx, { channels: channelsFromReminders(patch.defaultReminders) });
  const updated = (await ctx.repos.spaces.update(id, patch)) ?? space;
  const projects = await ctx.repos.spaces.projects().list(id);
  return lww(baseVersion, space.version, spaceToDto(updated, projects));
}

export async function archiveSpace(ctx: ServiceCtx, id: string, baseVersion: number | undefined): Promise<Mut<SpaceDTO>> {
  const space = await loadSpaceOr404(ctx, id);
  const updated = (await ctx.repos.spaces.update(id, { archivedAt: ctx.clock.now() })) ?? space;
  const projects = await ctx.repos.spaces.projects().list(id);
  return lww(baseVersion, space.version, spaceToDto(updated, projects));
}

export async function restoreSpace(ctx: ServiceCtx, id: string, baseVersion: number | undefined): Promise<Mut<SpaceDTO>> {
  const space = await loadSpaceOr404(ctx, id);
  const updated = (await ctx.repos.spaces.update(id, { archivedAt: null })) ?? space;
  const projects = await ctx.repos.spaces.projects().list(id);
  return lww(baseVersion, space.version, spaceToDto(updated, projects));
}

export async function deleteSpace(ctx: ServiceCtx, id: string): Promise<{ ok: true }> {
  const space = await loadSpaceOr404(ctx, id);
  if (space.archivedAt == null) {
    throw new ApiError('conflict', 'Only archived spaces can be deleted', { id });
  }
  // Children cascade via the spaces.id FK (projects/tasks/events/routines).
  await ctx.repos.spaces.hardDelete(id);
  return { ok: true };
}

export async function reorderSpaces(ctx: ServiceCtx, ids: string[]): Promise<{ ok: true }> {
  const existing = new Set((await ctx.repos.spaces.list()).map((s) => s.id));
  for (const id of ids) {
    if (!existing.has(id)) throw new ApiError('validation', 'Unknown space in reorder list', { id });
  }
  await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (id != null) await r.spaces.update(id, { sortOrder: i });
    }
  });
  return { ok: true };
}

export async function createProject(
  ctx: ServiceCtx,
  spaceId: string,
  body: ProjectInsert & { id: string },
  baseVersion: number | undefined,
): Promise<Mut<ProjectDTO>> {
  const space = await loadSpaceOr404(ctx, spaceId);
  if (space.kind !== 'goal') {
    throw new ApiError('validation', 'Projects require a goal space', { spaceId });
  }
  await assertOwnedRefs(ctx, { channels: channelsFromReminders(body.defaultReminders) });
  const project = await ctx.repos.spaces.projects().insert({ ...body, id: body.id });
  return lww(baseVersion, 0, projectToDto(project));
}

export async function patchProject(
  ctx: ServiceCtx,
  id: string,
  patch: ProjectPatch,
  baseVersion: number | undefined,
): Promise<Mut<ProjectDTO>> {
  const project = await loadProjectOr404(ctx, id);
  await assertOwnedRefs(ctx, { channels: channelsFromReminders(patch.defaultReminders) });
  const updated = (await ctx.repos.spaces.projects().update(id, patch)) ?? project;
  return lww(baseVersion, project.version, projectToDto(updated));
}

export async function deleteProject(ctx: ServiceCtx, id: string): Promise<{ ok: true }> {
  await loadProjectOr404(ctx, id);
  await ctx.repos.spaces.projects().softDelete(id);
  return { ok: true };
}

export async function restoreProject(
  ctx: ServiceCtx,
  id: string,
  baseVersion: number | undefined,
): Promise<Mut<ProjectDTO>> {
  const project = await ctx.repos.spaces.projects().findIncludingDeleted(id);
  if (!project || project.deletedAt == null) {
    throw new ApiError('not_found', 'Project not found');
  }
  await loadSpaceOr404(ctx, project.spaceId);
  await ctx.repos.spaces.projects().restore(id);
  const updated = (await ctx.repos.spaces.projects().find(id)) ?? project;
  return lww(baseVersion, project.version, projectToDto(updated));
}

export async function rotateSpaceIcsToken(
  ctx: ServiceCtx,
  spaceId: string,
  baseVersion: number | undefined,
): Promise<Mut<{ icsToken: string }>> {
  const space = await loadSpaceOr404(ctx, spaceId);
  const token = randomToken(32);
  await ctx.repos.spaces.update(spaceId, { icsToken: token });
  return lww(baseVersion, space.version, { icsToken: token });
}

// ---- weekly targets ----

export async function getTargets(ctx: ServiceCtx, week: string): Promise<TargetDTO> {
  const settings = await ctx.repos.settings.get();
  const tz = settings.timezone;
  const boundaries = settings.dayBoundaries;
  const weekStart = settings.resolvedLocale.weekStart;
  const delta = (weekdayOf(week) - weekStart + 7) % 7;
  const ws = addDays(week, -delta);
  const from = dayStartInstant(ws, boundaries, tz);
  const to = dayStartInstant(addDays(ws, 7), boundaries, tz);

  const [spaces, tasks] = await Promise.all([ctx.repos.spaces.list(), ctx.repos.tasks.list()]);
  const out: SpaceTarget[] = [];
  for (const space of spaces) {
    if (space.archivedAt != null) continue;
    const projects = await ctx.repos.spaces.projects().list(space.id);
    const projectTargets: ProjectTarget[] = [];
    let done = 0;
    let planned = 0;
    for (const project of projects) {
      const group = tasks.filter((t) => t.projectId === project.id);
      const agg = targets(group, { from, to });
      done += agg.done;
      planned += agg.planned;
      projectTargets.push({ projectId: project.id, done: agg.done, planned: agg.planned, target: project.weeklyTargetMin });
    }
    const direct = targets(tasks.filter((t) => t.spaceId === space.id && t.projectId == null), { from, to });
    done += direct.done;
    planned += direct.planned;
    out.push({
      spaceId: space.id,
      done,
      planned,
      target: space.weeklyTargetMin,
      projects: projectTargets,
    });
  }
  return { week: ws, spaces: out };
}

// ---- mappers ----

export function spaceToDto(space: SpaceDomain, projects: ProjectDomain[]): SpaceDTO {
  return {
    id: space.id,
    kind: space.kind,
    name: space.name,
    color: space.color,
    icon: space.icon,
    visible: space.visible,
    archivedAt: space.archivedAt,
    sortOrder: space.sortOrder,
    weeklyTargetMin: space.weeklyTargetMin,
    defaultReminders: space.defaultReminders,
    icsToken: space.icsToken,
    projects: projects.map(projectToDto),
    createdAt: space.createdAt,
    updatedAt: space.updatedAt,
    version: space.version,
  };
}

export function projectToDto(project: ProjectDomain): ProjectDTO {
  return {
    id: project.id,
    spaceId: project.spaceId,
    name: project.name,
    color: project.color,
    visible: project.visible,
    archivedAt: project.archivedAt,
    sortOrder: project.sortOrder,
    weeklyTargetMin: project.weeklyTargetMin,
    defaultReminders: project.defaultReminders,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    version: project.version,
  };
}

async function loadSpaceOr404(ctx: ServiceCtx, id: string): Promise<SpaceDomain> {
  const space = await ctx.repos.spaces.find(id);
  if (!space) throw new ApiError('not_found', 'Space not found');
  return space;
}

async function loadProjectOr404(ctx: ServiceCtx, id: string): Promise<ProjectDomain> {
  const project = await ctx.repos.spaces.projects().find(id);
  if (!project) throw new ApiError('not_found', 'Project not found');
  return project;
}
