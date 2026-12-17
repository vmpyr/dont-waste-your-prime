import type { ActivityKind, EpochMs, ReflectionReason, SkipReason } from '@prime/contracts';
import { floorTo } from '../time/helpers.ts';
import type { TaskLike } from './types.ts';

export type TransitionCtx = { now: EpochMs; estimateMin?: number };

export type CompletePayload = {
  finishedAt: EpochMs;
  startedAt?: EpochMs;
  durationMin?: number;
  reflectionReason?: ReflectionReason | SkipReason;
  reflectionText?: string;
  notesMd?: string;
  templateValues?: Record<string, unknown>;
};

export type TransitionAction =
  | { type: 'schedule'; startAt: EpochMs; endAt: EpochMs }
  | { type: 'unschedule' }
  | { type: 'startTimer' }
  | { type: 'stopTimer' }
  | { type: 'complete'; payload: CompletePayload }
  | { type: 'skip'; reason: SkipReason; text?: string }
  | { type: 'reopen' }
  | { type: 'autoSkip' };

export type Activity = { kind: ActivityKind; at: EpochMs; data?: Record<string, unknown> | null };

export type TransitionResult =
  | { ok: true; patch: Partial<TaskLike>; activity: Activity[] }
  | { ok: false; code: 'invalid_transition' };

/** State machine — pure, used by server and optimistic client updates. */
export function transition(task: TaskLike, action: TransitionAction, ctx: TransitionCtx): TransitionResult {
  switch (action.type) {
    case 'schedule': {
      if (task.status !== 'unscheduled' && task.status !== 'scheduled') return invalid();
      return {
        ok: true,
        patch: { status: 'scheduled', startAt: action.startAt, endAt: action.endAt },
        activity: [{ kind: task.status === 'scheduled' ? 'rescheduled' : 'scheduled', at: ctx.now }],
      };
    }
    case 'unschedule': {
      if (task.status !== 'scheduled') return invalid();
      return {
        ok: true,
        patch: { status: 'unscheduled', startAt: null, endAt: null },
        activity: [{ kind: 'unscheduled', at: ctx.now }],
      };
    }
    case 'startTimer': {
      if (task.status !== 'unscheduled' && task.status !== 'scheduled' && task.status !== 'in_progress') {
        return invalid();
      }
      const patch: Partial<TaskLike> = { status: 'in_progress' };
      if (task.status === 'unscheduled') {
        const start = floorTo(ctx.now, 5);
        patch.startAt = start;
        patch.endAt = start + (ctx.estimateMin ?? task.estimateMin) * 60000;
      }
      // Remember the pre-timer status so a discarded timer can restore it.
      if (task.status === 'unscheduled' || task.status === 'scheduled') {
        patch.statusBeforeClose = task.status;
      }
      return { ok: true, patch, activity: [{ kind: 'started', at: ctx.now }] };
    }
    case 'stopTimer': {
      if (task.status !== 'in_progress') return invalid();
      return { ok: true, patch: {}, activity: [] };
    }
    case 'complete': {
      const from = task.status;
      if (from !== 'unscheduled' && from !== 'scheduled' && from !== 'in_progress') return invalid();
      const { payload } = action;
      const startedAt = payload.startedAt ?? task.actualStartAt;
      const duration =
        payload.durationMin ??
        (startedAt != null ? Math.max(0, Math.round((payload.finishedAt - startedAt) / 60000)) : undefined);
      const patch: Partial<TaskLike> = {
        status: 'done',
        statusBeforeClose: from,
        actualStartAt: startedAt ?? null,
        finishedAt: payload.finishedAt,
        actualDurationMin: duration ?? task.actualDurationMin,
        reflectionReason: payload.reflectionReason ?? task.reflectionReason,
        reflectionText: payload.reflectionText ?? task.reflectionText,
        autoSkipped: false,
      };
      if (payload.notesMd != null) patch.notesMd = payload.notesMd;
      if (payload.templateValues != null) patch.templateValues = payload.templateValues;
      if (from === 'unscheduled') {
        const d = duration ?? task.estimateMin;
        patch.startAt = payload.finishedAt - d * 60000;
        patch.endAt = payload.finishedAt;
        patch.logged = true;
      }
      return { ok: true, patch, activity: [{ kind: 'completed', at: ctx.now, data: { finishedAt: payload.finishedAt } }] };
    }
    case 'skip': {
      const from = task.status;
      if (from !== 'unscheduled' && from !== 'scheduled' && from !== 'in_progress') return invalid();
      return {
        ok: true,
        patch: {
          status: 'skipped',
          statusBeforeClose: from,
          reflectionReason: action.reason,
          reflectionText: action.text ?? task.reflectionText,
          autoSkipped: false,
        },
        activity: [{ kind: 'skipped', at: ctx.now, data: { reason: action.reason } }],
      };
    }
    case 'reopen': {
      if (task.status !== 'done' && task.status !== 'skipped') return invalid();
      const from = task.statusBeforeClose ?? 'unscheduled';
      const patch: Partial<TaskLike> = {
        status: from,
        statusBeforeClose: null,
        actualStartAt: null,
        finishedAt: null,
        actualDurationMin: null,
        reflectionReason: null,
        reflectionText: null,
        autoSkipped: false,
      };
      if (task.logged) {
        patch.logged = false;
        patch.startAt = null;
        patch.endAt = null;
      }
      return { ok: true, patch, activity: [{ kind: 'reopened', at: ctx.now }] };
    }
    case 'autoSkip': {
      if (task.status !== 'scheduled') return invalid();
      return {
        ok: true,
        patch: { status: 'skipped', statusBeforeClose: 'scheduled', reflectionReason: 'no_reason', autoSkipped: true },
        activity: [{ kind: 'auto_skipped', at: ctx.now }],
      };
    }
  }
}

function invalid(): TransitionResult {
  return { ok: false, code: 'invalid_transition' };
}

export function isInvalidResult(r: TransitionResult): r is { ok: false; code: 'invalid_transition' } {
  return !r.ok;
}