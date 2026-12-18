import type { Hono } from 'hono';
import {
  archiveRoutine as archiveRoutineEp,
  createRoutine as createRoutineEp,
  deleteRoutine as deleteRoutineEp,
  getRoutine as getRoutineEp,
  listRoutines as listRoutinesEp,
  patchRoutine as patchRoutineEp,
  previewRoutine as previewRoutineEp,
  restoreRoutine as restoreRoutineEp,
  unarchiveRoutine as unarchiveRoutineEp,
} from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { registerEndpoint } from '../registerEndpoint.ts';
import * as routines from '../../services/routines/routinesService.ts';

const KEYS = ['routines', 'routine', 'calendar', 'tasks', 'upcoming'] as const;

export function registerRoutines(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, listRoutinesEp, async (ctx) => routines.listRoutines(ctx));

  registerEndpoint(api, deps, getRoutineEp, async (ctx, _c, input) => routines.getRoutine(ctx, input.params.id));

  registerEndpoint(
    api,
    deps,
    createRoutineEp,
    async (ctx, _c, input) => {
      const mut = await routines.createRoutine(ctx, input.body, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...KEYS] },
  );

  registerEndpoint(
    api,
    deps,
    patchRoutineEp,
    async (ctx, _c, input) => {
      const mut = await routines.patchRoutine(ctx, input.params.id, input.body, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...KEYS] },
  );

  registerEndpoint(
    api,
    deps,
    archiveRoutineEp,
    async (ctx, _c, input) => {
      const mut = await routines.archiveRoutine(ctx, input.params.id, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...KEYS] },
  );

  registerEndpoint(
    api,
    deps,
    unarchiveRoutineEp,
    async (ctx, _c, input) => {
      const mut = await routines.unarchiveRoutine(ctx, input.params.id, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...KEYS] },
  );

  registerEndpoint(
    api,
    deps,
    restoreRoutineEp,
    async (ctx, _c, input) => {
      const mut = await routines.restoreRoutine(ctx, input.params.id, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...KEYS] },
  );

  registerEndpoint(
    api,
    deps,
    deleteRoutineEp,
    async (ctx, _c, input) => routines.deleteRoutine(ctx, input.params.id),
    { invalidate: [...KEYS] },
  );

  registerEndpoint(api, deps, previewRoutineEp, async (ctx, _c, input) =>
    routines.previewRoutine(ctx, { mode: input.body.mode, rule: input.body.rule }),
  );
}
