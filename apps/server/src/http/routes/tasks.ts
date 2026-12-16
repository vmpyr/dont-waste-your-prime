import type { Hono } from 'hono';
import {
  applyMove as applyMoveEp,
  completeTask as completeTaskEp,
  createTask as createTaskEp,
  deleteTask as deleteTaskEp,
  duplicateTask as duplicateTaskEp,
  getTask as getTaskEp,
  listTasks as listTasksEp,
  patchTask as patchTaskEp,
  reopenTask as reopenTaskEp,
  restoreTask as restoreTaskEp,
  scheduleTask as scheduleTaskEp,
  skipTask as skipTaskEp,
  unscheduleTask as unscheduleTaskEp,
} from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { registerEndpoint } from '../registerEndpoint.ts';
import * as tasks from '../../services/tasks/tasksService.ts';

const TASK_KEYS = ['tasks', 'calendar', 'upcoming', 'task'] as const;

export function registerTasks(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, listTasksEp, async (ctx, _c, input) =>
    input.query.view === 'unscheduled' ? tasks.listUnscheduled(ctx) : tasks.listOverdue(ctx),
  );

  registerEndpoint(api, deps, getTaskEp, async (ctx, _c, input) => tasks.getTaskDetail(ctx, input.params.id));

  registerEndpoint(
    api,
    deps,
    createTaskEp,
    async (ctx, _c, input) => {
      const mut = await tasks.createTask(ctx, input.body, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...TASK_KEYS] },
  );

  registerEndpoint(
    api,
    deps,
    patchTaskEp,
    async (ctx, _c, input) => {
      const mut = await tasks.patchTask(ctx, input.params.id, input.body, input.query.scope, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...TASK_KEYS] },
  );

  registerEndpoint(
    api,
    deps,
    deleteTaskEp,
    async (ctx, _c, input) => tasks.deleteTask(ctx, input.params.id, input.query.scope),
    { invalidate: [...TASK_KEYS, 'reports', 'targets'] },
  );

  registerEndpoint(
    api,
    deps,
    restoreTaskEp,
    async (ctx, _c, input) => {
      const mut = await tasks.restoreTask(ctx, input.params.id, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...TASK_KEYS] },
  );

  registerEndpoint(
    api,
    deps,
    scheduleTaskEp,
    async (ctx, _c, input) => {
      const mut = await tasks.scheduleTask(ctx, input.params.id, input.body.startAt, input.body.endAt, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...TASK_KEYS] },
  );

  registerEndpoint(
    api,
    deps,
    unscheduleTaskEp,
    async (ctx, _c, input) => {
      const mut = await tasks.unscheduleTask(ctx, input.params.id, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...TASK_KEYS] },
  );

  registerEndpoint(
    api,
    deps,
    completeTaskEp,
    async (ctx, _c, input) => {
      const mut = await tasks.completeTask(ctx, input.params.id, input.body, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...TASK_KEYS, 'reports', 'targets'] },
  );

  registerEndpoint(
    api,
    deps,
    skipTaskEp,
    async (ctx, _c, input) => {
      const mut = await tasks.skipTask(ctx, input.params.id, input.body.reason, input.body.text, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...TASK_KEYS, 'reports', 'targets'] },
  );

  registerEndpoint(
    api,
    deps,
    reopenTaskEp,
    async (ctx, _c, input) => {
      const mut = await tasks.reopenTask(ctx, input.params.id, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...TASK_KEYS, 'reports', 'targets'] },
  );

  registerEndpoint(
    api,
    deps,
    applyMoveEp,
    async (ctx, _c, input) => {
      const mut = await tasks.applyMove(ctx, input.params.id, input.query.scope, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...TASK_KEYS] },
  );

  registerEndpoint(
    api,
    deps,
    duplicateTaskEp,
    async (ctx, _c, input) => {
      const mut = await tasks.duplicateTask(ctx, input.params.id, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: [...TASK_KEYS] },
  );
}
