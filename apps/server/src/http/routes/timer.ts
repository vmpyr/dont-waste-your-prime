import type { Hono } from 'hono';
import {
  discardTimer as discardTimerEp,
  getTimer as getTimerEp,
  startTimer as startTimerEp,
  stopTimer as stopTimerEp,
} from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { registerEndpoint } from '../registerEndpoint.ts';
import * as timer from '../../services/timer/timerService.ts';

export function registerTimer(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, getTimerEp, async (ctx) => timer.getTimer(ctx));

  registerEndpoint(
    api,
    deps,
    startTimerEp,
    async (ctx, _c, input) => {
      const mut = await timer.startTimer(ctx, input.body.taskId, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: ['timer', 'task', 'tasks', 'calendar'] },
  );

  registerEndpoint(
    api,
    deps,
    stopTimerEp,
    async (ctx, _c, input) => {
      const mut = await timer.stopTimer(ctx, input.body.notDone, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: ['timer', 'task', 'tasks', 'calendar', 'reports'] },
  );

  registerEndpoint(
    api,
    deps,
    discardTimerEp,
    async (ctx, _c, input) => {
      const mut = await timer.discardTimer(ctx, input.body.baseVersion);
      return mut.conflict ? { ...mut.data, conflict: true } : mut.data;
    },
    { invalidate: ['timer', 'task', 'tasks', 'calendar'] },
  );
}
