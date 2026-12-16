import type { Interval } from '@prime/contracts';
import type { ServiceCtx } from '../context.ts';
import { markReportsStale } from './stale.ts';

/** Item-change shape the hook registry passes (structural, not imported). */
export interface ItemChangeLike {
  ref: { kind: 'task' | 'event'; id: string };
  oldIntervals: Interval[];
  newIntervals: Interval[];
}

/** The slice of the item hook registry wireReports needs (structural DI). */
export interface ItemHookRegistry {
  registerItemHook(
    hook: (ctx: ServiceCtx, change: ItemChangeLike) => Promise<void> | void,
  ): void;
}

/**
 * Subscribe the reports service to item changes: any old/new interval that
 * changed marks overlapping stored reports as stale. Callers pass their own
 * item-hook registry (`wireReports({ registerItemHook })`).
 */
export function wireReports(registry: ItemHookRegistry): void {
  registry.registerItemHook((ctx, change) =>
    markReportsStale(ctx, [...change.oldIntervals, ...change.newIntervals]),
  );
}
