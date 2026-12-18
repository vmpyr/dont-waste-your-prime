import type { Hono } from 'hono';
import {
  createTimeEntry as createTimeEntryEp,
  deleteTimeEntry as deleteTimeEntryEp,
  patchTimeEntry as patchTimeEntryEp,
} from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { registerEndpoint } from '../registerEndpoint.ts';
import * as timeEntries from '../../services/tasks/timeEntriesService.ts';

const KEYS = ['task', 'tasks', 'calendar', 'reports'] as const;

export function registerTimeEntries(api: Hono, deps: Deps): void {
  registerEndpoint(
    api,
    deps,
    createTimeEntryEp,
    async (ctx, _c, input) => {
      const mut = await timeEntries.createTimeEntry(ctx, input.params.id, input.body.startAt, input.body.endAt, input.body.baseVersion, input.body.id);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...KEYS] },
  );

  registerEndpoint(
    api,
    deps,
    patchTimeEntryEp,
    async (ctx, _c, input) => {
      const mut = await timeEntries.patchTimeEntry(ctx, input.params.id, input.body, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...KEYS] },
  );

  registerEndpoint(
    api,
    deps,
    deleteTimeEntryEp,
    async (ctx, _c, input) => timeEntries.deleteTimeEntry(ctx, input.params.id),
    { invalidate: [...KEYS] },
  );
}
