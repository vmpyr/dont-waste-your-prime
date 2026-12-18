import type { Hono } from 'hono';
import {
  archiveSpace as archiveSpaceEp,
  createProject as createProjectEp,
  createSpace as createSpaceEp,
  deleteProject as deleteProjectEp,
  deleteSpace as deleteSpaceEp,
  listSpaces as listSpacesEp,
  patchProject as patchProjectEp,
  patchSpace as patchSpaceEp,
  reorderSpaces as reorderSpacesEp,
  restoreProject as restoreProjectEp,
  restoreSpace as restoreSpaceEp,
  rotateSpaceIcsToken as rotateSpaceIcsTokenEp,
} from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { registerEndpoint } from '../registerEndpoint.ts';
import * as spaces from '../../services/spaces/spacesService.ts';

export function registerSpaces(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, listSpacesEp, async (ctx, _c, input) => spaces.listSpaces(ctx, input.query.archived));

  registerEndpoint(
    api,
    deps,
    createSpaceEp,
    async (ctx, _c, input) => {
      const mut = await spaces.createSpace(ctx, input.body, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: ['spaces', 'targets'] },
  );

  registerEndpoint(
    api,
    deps,
    patchSpaceEp,
    async (ctx, _c, input) => {
      const mut = await spaces.patchSpace(ctx, input.params.id, input.body, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: ['spaces', 'targets'] },
  );

  registerEndpoint(
    api,
    deps,
    archiveSpaceEp,
    async (ctx, _c, input) => {
      const mut = await spaces.archiveSpace(ctx, input.params.id, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: ['spaces', 'targets', 'calendar'] },
  );

  registerEndpoint(
    api,
    deps,
    restoreSpaceEp,
    async (ctx, _c, input) => {
      const mut = await spaces.restoreSpace(ctx, input.params.id, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: ['spaces', 'targets', 'calendar'] },
  );

  registerEndpoint(
    api,
    deps,
    deleteSpaceEp,
    async (ctx, _c, input) => spaces.deleteSpace(ctx, input.params.id),
    { invalidate: ['spaces', 'targets', 'calendar', 'tasks', 'event', 'routines'] },
  );

  registerEndpoint(
    api,
    deps,
    reorderSpacesEp,
    async (ctx, _c, input) => spaces.reorderSpaces(ctx, input.body.ids),
    { invalidate: ['spaces'] },
  );

  registerEndpoint(
    api,
    deps,
    createProjectEp,
    async (ctx, _c, input) => {
      const mut = await spaces.createProject(ctx, input.params.id, { ...input.body, spaceId: input.params.id }, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: ['spaces', 'targets'] },
  );

  registerEndpoint(
    api,
    deps,
    patchProjectEp,
    async (ctx, _c, input) => {
      const mut = await spaces.patchProject(ctx, input.params.id, input.body, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: ['spaces', 'targets'] },
  );

  registerEndpoint(
    api,
    deps,
    deleteProjectEp,
    async (ctx, _c, input) => spaces.deleteProject(ctx, input.params.id),
    { invalidate: ['spaces', 'targets', 'calendar'] },
  );

  registerEndpoint(
    api,
    deps,
    restoreProjectEp,
    async (ctx, _c, input) => {
      const mut = await spaces.restoreProject(ctx, input.params.id, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: ['spaces', 'targets', 'calendar'] },
  );

  registerEndpoint(
    api,
    deps,
    rotateSpaceIcsTokenEp,
    async (ctx, _c, input) => {
      const mut = await spaces.rotateSpaceIcsToken(ctx, input.params.id, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: ['spaces'] },
  );
}
