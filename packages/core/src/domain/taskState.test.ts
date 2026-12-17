import { describe, expect, it } from 'vitest';
import type { TaskStatus } from '@prime/contracts';
import type { TransitionAction } from './taskState.ts';
import { transition } from './taskState.ts';
import type { TaskLike } from './types.ts';
import { toInstant } from '../time/helpers.ts';

const ber = 'Europe/Berlin';
const STATUSES: TaskStatus[] = ['unscheduled', 'scheduled', 'in_progress', 'done', 'skipped'];

const task = (over: Partial<TaskLike> = {}): TaskLike => ({
  status: 'unscheduled',
  startAt: null,
  endAt: null,
  estimateMin: 60,
  routineId: null,
  deadlineAt: null,
  deadlineAllDay: false,
  actualStartAt: null,
  finishedAt: null,
  actualDurationMin: null,
  reflectionReason: null,
  reflectionText: null,
  autoSkipped: false,
  logged: false,
  statusBeforeClose: null,
  notesMd: '',
  templateValues: {},
  ...over,
});

const ACTIONS: TransitionAction[] = [
  { type: 'schedule', startAt: 1000, endAt: 2000 },
  { type: 'unschedule' },
  { type: 'startTimer' },
  { type: 'stopTimer' },
  { type: 'complete', payload: { finishedAt: 5000 } },
  { type: 'skip', reason: 'no_time' },
  { type: 'reopen' },
  { type: 'autoSkip' },
];

const ctx = { now: 3000 };

describe('transition — table-driven over all action × status pairs', () => {
  for (const status of STATUSES) {
    for (const action of ACTIONS) {
      it(`${action.type} from ${status}`, () => {
        const res = transition(task({ status, startAt: 1000, endAt: 2000 }), action, ctx);
        const fromAllowed =
          (action.type === 'schedule' && (status === 'unscheduled' || status === 'scheduled')) ||
          (action.type === 'unschedule' && status === 'scheduled') ||
          (action.type === 'startTimer' &&
            (status === 'unscheduled' || status === 'scheduled' || status === 'in_progress')) ||
          (action.type === 'stopTimer' && status === 'in_progress') ||
          (action.type === 'complete' &&
            (status === 'unscheduled' || status === 'scheduled' || status === 'in_progress')) ||
          (action.type === 'skip' &&
            (status === 'unscheduled' || status === 'scheduled' || status === 'in_progress')) ||
          (action.type === 'reopen' && (status === 'done' || status === 'skipped')) ||
          (action.type === 'autoSkip' && status === 'scheduled');
        if (fromAllowed) {
          expect(res.ok).toBe(true);
          if (res.ok) expect(Array.isArray(res.activity)).toBe(true);
        } else {
          expect(res).toEqual({ ok: false, code: 'invalid_transition' });
        }
      });
    }
  }
});

describe('transition — side effects', () => {
  it('schedule sets status + times, rescheduled when already scheduled', () => {
    const fromUnsched = transition(task({ status: 'unscheduled' }), { type: 'schedule', startAt: 100, endAt: 200 }, ctx);
    expect(fromUnsched.ok && fromUnsched.patch).toMatchObject({ status: 'scheduled', startAt: 100, endAt: 200 });
    if (fromUnsched.ok) expect(fromUnsched.activity[0]?.kind).toBe('scheduled');

    const fromSched = transition(task({ status: 'scheduled', startAt: 100, endAt: 200 }), { type: 'schedule', startAt: 300, endAt: 400 }, ctx);
    if (fromSched.ok) expect(fromSched.activity[0]?.kind).toBe('rescheduled');
  });

  it('startTimer on unscheduled sets floor(now,5m) start and estimate end', () => {
    const res = transition(task({ status: 'unscheduled', estimateMin: 90 }), { type: 'startTimer' }, { now: 3000000 + 3 * 60000 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.patch.startAt).toBe(3000000);
      expect(res.patch.endAt).toBe(3000000 + 90 * 60000);
      expect(res.patch.status).toBe('in_progress');
    }
  });

  it('complete on unscheduled logs and back-fills start/end', () => {
    const finished = 5000000;
    const res = transition(task({ status: 'unscheduled', estimateMin: 60 }), { type: 'complete', payload: { finishedAt: finished, startedAt: finished - 45 * 60000 } }, ctx);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.patch).toMatchObject({
        status: 'done',
        statusBeforeClose: 'unscheduled',
        startAt: finished - 45 * 60000,
        endAt: finished,
        logged: true,
        actualDurationMin: 45,
      });
    }
  });

  it('complete on scheduled keeps start/end and records completion', () => {
    const start = toInstant('2026-12-16', '09:00', ber);
    const end = toInstant('2026-12-16', '10:00', ber);
    const finished = toInstant('2026-12-16', '10:30', ber);
    const res = transition(
      task({ status: 'scheduled', startAt: start, endAt: end, estimateMin: 60 }),
      { type: 'complete', payload: { finishedAt: finished, startedAt: start } },
      ctx,
    );
    if (res.ok) {
      expect(res.patch).toMatchObject({ status: 'done', statusBeforeClose: 'scheduled', actualDurationMin: 90 });
      expect(res.patch.logged).toBeUndefined();
      expect(res.patch.startAt).toBeUndefined(); // scheduled keeps its own times
    }
  });

  it('complete clamps a negative duration to zero', () => {
    const finished = toInstant('2026-12-16', '10:00', ber);
    const afterFinish = toInstant('2026-12-16', '11:00', ber);
    const res = transition(
      task({ status: 'scheduled', startAt: afterFinish, endAt: afterFinish + 3600000, estimateMin: 60 }),
      { type: 'complete', payload: { finishedAt: finished, startedAt: afterFinish } },
      ctx,
    );
    if (res.ok) {
      expect(res.patch.actualDurationMin).toBe(0);
    }
  });

  it('skip records reason and statusBeforeClose', () => {
    const res = transition(task({ status: 'in_progress' }), { type: 'skip', reason: 'deprioritized', text: 'later' }, ctx);
    if (res.ok) {
      expect(res.patch).toMatchObject({ status: 'skipped', statusBeforeClose: 'in_progress', reflectionReason: 'deprioritized', reflectionText: 'later' });
    }
  });

  it('reopen returns to statusBeforeClose and clears completion fields', () => {
    const res = transition(
      task({ status: 'done', statusBeforeClose: 'scheduled', finishedAt: 5000, actualDurationMin: 40, logged: false }),
      { type: 'reopen' },
      ctx,
    );
    if (res.ok) {
      expect(res.patch.status).toBe('scheduled');
      expect(res.patch.finishedAt).toBeNull();
      expect(res.patch.actualDurationMin).toBeNull();
      expect(res.patch.statusBeforeClose).toBeNull();
    }
  });

  it('reopen of a logged task reverts to unscheduled and clears start/end', () => {
    const res = transition(
      task({ status: 'done', statusBeforeClose: 'unscheduled', logged: true, startAt: 1000, endAt: 2000 }),
      { type: 'reopen' },
      ctx,
    );
    if (res.ok) {
      expect(res.patch).toMatchObject({ status: 'unscheduled', logged: false, startAt: null, endAt: null });
    }
  });

  it('autoSkip sets no_reason + autoSkipped', () => {
    const res = transition(task({ status: 'scheduled', startAt: 1000, endAt: 2000 }), { type: 'autoSkip' }, ctx);
    if (res.ok) {
      expect(res.patch).toMatchObject({ status: 'skipped', statusBeforeClose: 'scheduled', reflectionReason: 'no_reason', autoSkipped: true });
      expect(res.activity[0]?.kind).toBe('auto_skipped');
    }
  });

  it('unschedule clears start/end', () => {
    const res = transition(task({ status: 'scheduled', startAt: 1000, endAt: 2000 }), { type: 'unschedule' }, ctx);
    if (res.ok) {
      expect(res.patch).toMatchObject({ status: 'unscheduled', startAt: null, endAt: null });
      expect(res.activity[0]?.kind).toBe('unscheduled');
    }
  });

  it('stopTimer from in_progress is valid with no patch', () => {
    const res = transition(task({ status: 'in_progress' }), { type: 'stopTimer' }, ctx);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.patch).toEqual({});
  });
});