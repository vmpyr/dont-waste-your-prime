import type { Deps, ServiceCtx } from '../context.ts';
import { runLearnBreaksJob } from '../../jobs/learn.ts';

// Scheduler hook-in point. jobs/scheduler.ts owns registration; the server
// calls `wireScheduling({ registerJob, onTasksScheduled })` once the scheduler
// exists. The JobDefinition shape is structural on purpose — it must line up
// with the registry's registerJob without importing it.

export interface SchedulingJobDef {
  cadence?: string;
  run: (deps: Deps) => void | Promise<void>;
}

export interface SchedulingWireApi {
  registerJob: (name: string, def: SchedulingJobDef) => void;
  registerItemHook?: (name: string, hook: unknown) => void;
  /** Fired after plan accept so reminders/reports hooks can react. */
  onTasksScheduled?: (ctx: ServiceCtx, taskIds: string[]) => void | Promise<void>;
}

let afterTasksChanged: ((ctx: ServiceCtx, taskIds: string[]) => void | Promise<void>) | null = null;

export function wireScheduling(api: SchedulingWireApi): void {
  afterTasksChanged = api.onTasksScheduled ?? null;
  api.registerJob('learn.breaks', {
    cadence: 'hourly',
    run: (deps) => runLearnBreaksJob(deps),
  });
}

export async function runAfterTasksChanged(ctx: ServiceCtx, taskIds: string[]): Promise<void> {
  if (afterTasksChanged) await afterTasksChanged(ctx, taskIds);
}
