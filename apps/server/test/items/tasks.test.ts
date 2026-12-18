import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { newId } from '@prime/contracts';
import { createTestApp, setupInstance, type TestApp } from '../app.ts';
import { api, createSpace, createTask, registerUser } from './helpers.ts';
import { repos } from '../../src/repos/index.ts';

let app: Hono;
let t: TestApp;

async function fresh(): Promise<TestApp> {
  t = await createTestApp();
  app = t.app;
  return t;
}

afterEach(async () => {
  await t?.close();
});

describe('tasks', () => {
  it('creates, reads detail, patches and deletes a task', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const created = await createTask(app, s.cookie, spaceId, { estimateMin: 30 });
    expect(created.body.status).toBe('unscheduled');
    expect(created.body.version).toBe(1);

    const detail = await api(app, s.cookie, 'GET', `/api/v1/tasks/${created.id}`);
    expect(detail.status).toBe(200);
    const detailBody = detail.body as { task: { title: string }; activity: unknown[]; timeEntries: unknown[] };
    expect(detailBody.task.title).toBe('Test task');
    expect(detailBody.activity.some((a) => (a as { kind: string }).kind === 'created')).toBe(true);

    const patched = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${created.id}`, { title: 'Renamed' });
    expect((patched.body as { title: string }).title).toBe('Renamed');

    const del = await api(app, s.cookie, 'DELETE', `/api/v1/tasks/${created.id}`);
    expect(del.status).toBe(200);
    const gone = await api(app, s.cookie, 'GET', `/api/v1/tasks/${created.id}`);
    expect(gone.status).toBe(404);
  });

  it('restores a soft-deleted task', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId);
    await api(app, s.cookie, 'DELETE', `/api/v1/tasks/${id}`);
    const restored = await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/restore`, {});
    expect(restored.status).toBe(200);
    expect((restored.body as { id: string }).id).toBe(id);
  });

  it('schedules, completes, skips and reopens through the state machine', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId, { estimateMin: 60 });

    const scheduled = await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/schedule`, {
      startAt: Date.parse('2026-12-16T09:00:00Z'),
      endAt: Date.parse('2026-12-16T10:00:00Z'),
    });
    expect((scheduled.body as { status: string }).status).toBe('scheduled');

    const completed = await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/complete`, {
      finishedAt: Date.parse('2026-12-16T10:00:00Z'),
      startedAt: Date.parse('2026-12-16T09:15:00Z'),
      reflectionReason: 'underestimated',
    });
    expect(completed.status).toBe(200);
    const doneBody = completed.body as { status: string; completion: { reflectionKind: string | null; reflectionReason: string; durationMin: number } };
    expect(doneBody.status).toBe('done');
    expect(doneBody.completion.durationMin).toBe(45);
    expect(doneBody.completion.reflectionReason).toBe('underestimated');

    const reopened = await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/reopen`, {});
    expect((reopened.body as { status: string }).status).toBe('scheduled');

    const skipped = await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/skip`, { reason: 'no_time' });
    expect((skipped.body as { status: string }).status).toBe('skipped');
  });

  it('rejects illegal transitions with 409', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId);
    // unschedule requires scheduled
    const res = await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/unschedule`, {});
    expect(res.status).toBe(409);
    expect((res.body as { error: { code: string } }).error.code).toBe('invalid_transition');
    // reopen requires done/skipped
    const reopen = await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/reopen`, {});
    expect(reopen.status).toBe(409);
  });

  it('duplicates a task as a fresh unscheduled copy', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId, { deadlineAt: Date.parse('2026-12-20T23:59:00Z') });
    const dup = await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/duplicate`, {});
    expect(dup.status).toBe(200);
    const body = dup.body as { id: string; status: string; deadlineAt: number | null };
    expect(body.id).not.toBe(id);
    expect(body.status).toBe('unscheduled');
    expect(body.deadlineAt).toBe(Date.parse('2026-12-20T23:59:00Z'));
  });

  it('lists unscheduled backlog and overdue views', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const now = Date.parse('2026-12-16T12:00:00Z');
    t.clock.set(now);
    const back = await createTask(app, s.cookie, spaceId);
    void back;
    // a scheduled task that ended past its missed grace
    const late = await createTask(app, s.cookie, spaceId);
    await api(app, s.cookie, 'POST', `/api/v1/tasks/${late.id}/schedule`, {
      startAt: Date.parse('2026-12-16T08:00:00Z'),
      endAt: Date.parse('2026-12-16T09:00:00Z'),
    });
    // deadline-passed unscheduled task
    const overdue = await createTask(app, s.cookie, spaceId, { deadlineAt: Date.parse('2026-12-15T23:59:00Z') });

    const unsched = await api(app, s.cookie, 'GET', '/api/v1/tasks?view=unscheduled');
    // backlog excludes the missed (overdue) tasks
    expect((unsched.body as Array<{ id: string }>).length).toBe(1);

    const over = await api(app, s.cookie, 'GET', '/api/v1/tasks?view=overdue');
    const overIds = (over.body as Array<{ id: string }>).map((x) => x.id);
    expect(overIds).toContain(late.id);
    expect(overIds).toContain(overdue.id);
  });

  it('edits the completion record of a done task and recomputes duration', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId, { estimateMin: 60 });
    await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/complete`, {
      finishedAt: Date.parse('2026-12-16T10:00:00Z'),
      startedAt: Date.parse('2026-12-16T09:00:00Z'),
      reflectionReason: 'underestimated',
      reflectionText: 'took longer',
    });
    const edited = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${id}`, {
      completion: {
        startedAt: Date.parse('2026-12-16T09:15:00Z'),
        finishedAt: Date.parse('2026-12-16T10:30:00Z'),
        reflectionReason: 'distracted',
        reflectionText: 'revised',
      },
    });
    expect(edited.status).toBe(200);
    const body = edited.body as {
      status: string;
      completion: { startedAt: number | null; finishedAt: number | null; durationMin: number; reflectionReason: string | null; reflectionText: string };
    };
    expect(body.status).toBe('done');
    expect(body.completion.startedAt).toBe(Date.parse('2026-12-16T09:15:00Z'));
    expect(body.completion.finishedAt).toBe(Date.parse('2026-12-16T10:30:00Z'));
    expect(body.completion.durationMin).toBe(75);
    expect(body.completion.reflectionReason).toBe('distracted');
    expect(body.completion.reflectionText).toBe('revised');
    // the edit is audited
    const detail = await api(app, s.cookie, 'GET', `/api/v1/tasks/${id}`);
    const kinds = (detail.body as { activity: Array<{ kind: string }> }).activity.map((a) => a.kind);
    expect(kinds).toContain('reflection_edited');
  });

  it('edits the skip reason/text of a skipped task', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId);
    await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/skip`, { reason: 'no_time', text: 'busy day' });
    const edited = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${id}`, {
      completion: { reflectionReason: 'deprioritized', reflectionText: 'moved down' },
    });
    expect(edited.status).toBe(200);
    const completion = (edited.body as { completion: { reflectionReason: string | null; reflectionText: string } }).completion;
    expect(completion.reflectionReason).toBe('deprioritized');
    expect(completion.reflectionText).toBe('moved down');
  });

  it('validates finishedAt >= startedAt on complete and completion edits', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId, { estimateMin: 60 });
    const start = Date.parse('2026-12-16T10:00:00Z');

    // finishedAt before startedAt is a validation error, not a stored negative duration.
    const inverted = await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/complete`, {
      finishedAt: start - 60_000,
      startedAt: start,
    });
    expect(inverted.status).toBe(422);

    // A valid completion (even completing early) records a non-negative duration.
    const ok = await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/complete`, {
      finishedAt: start,
      startedAt: start - 30 * 60_000,
    });
    expect(ok.status).toBe(200);
    expect((ok.body as { completion: { durationMin: number } }).completion.durationMin).toBe(30);

    // The calendar response stays valid (this was a 500 before the fix).
    const cal = await api(app, s.cookie, 'GET', '/api/v1/calendar?from=2026-12-15&to=2026-12-18');
    expect(cal.status).toBe(200);

    // Completion edits with inverted times are rejected too.
    const edit = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${id}`, {
      completion: { startedAt: start, finishedAt: start - 60_000 },
    });
    expect(edit.status).toBe(422);
  });

  it('clamps a bad stored duration to zero in responses (migration-free repair)', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    // Simulate a pre-existing bad row: done task whose startedAt lands after
    // its finishedAt (would have stored a negative duration).
    await repos({ db: t.db.db, userId: s.adminId }).tasks.insert({
      spaceId,
      title: 'Bad duration row',
      estimateMin: 30,
      status: 'done',
      startAt: Date.parse('2026-12-16T09:00:00Z'),
      endAt: Date.parse('2026-12-16T10:00:00Z'),
      actualStartAt: Date.parse('2026-12-16T11:00:00Z'),
      finishedAt: Date.parse('2026-12-16T10:30:00Z'),
      actualDurationMin: -30,
    });
    const cal = await api(app, s.cookie, 'GET', '/api/v1/calendar?from=2026-12-15&to=2026-12-18');
    expect(cal.status).toBe(200);
    const row = (cal.body as { tasks: Array<{ title: string; completion: { durationMin: number } | null }> }).tasks.find(
      (x) => x.title === 'Bad duration row',
    );
    expect(row).toBeTruthy();
    expect(row?.completion?.durationMin).toBe(0);
  });

  it('rejects completion edits with 409/422 in invalid states', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId);
    // not closed yet
    const notClosed = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${id}`, {
      completion: { reflectionReason: 'productive' },
    });
    expect(notClosed.status).toBe(409);
    expect((notClosed.body as { error: { code: string } }).error.code).toBe('invalid_transition');

    // skipped task cannot take a reflection (early/late) reason
    await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/skip`, { reason: 'forgot' });
    const badReason = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${id}`, {
      completion: { reflectionReason: 'productive' },
    });
    expect(badReason.status).toBe(422);

    // no_reason cannot be newly assigned to a skipped task
    const noReason = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${id}`, {
      completion: { reflectionReason: 'no_reason' },
    });
    expect(noReason.status).toBe(422);
    // but keeping an existing no_reason is fine
    const auto = await createTask(app, s.cookie, spaceId);
    await api(app, s.cookie, 'POST', `/api/v1/tasks/${auto.id}/skip`, { reason: 'no_reason' });
    const edited = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${auto.id}`, {
      completion: { reflectionReason: 'no_reason', reflectionText: 'kept' },
    });
    expect(edited.status).toBe(200);
    expect((edited.body as { completion: { reflectionReason: string | null } }).completion.reflectionReason).toBe('no_reason');
  });

  it('LWW conflict header on stale task patch', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId);
    const res = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${id}`, { title: 'new', baseVersion: 0 });
    expect(res.status).toBe(200);
    expect(res.headers.get('x-prime-conflict')).toBe('overwritten');
  });

  it('LWW: an up-to-date baseVersion is not a conflict', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const created = await createTask(app, s.cookie, spaceId);
    const version = created.body.version as number;
    const res = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${created.id}`, { title: 'fresh edit', baseVersion: version });
    expect(res.status).toBe(200);
    expect(res.headers.get('x-prime-conflict')).toBeNull();
    // the returned version bumped once; the same request against the new
    // version (i.e. baseVersion == pre-update version) is still not a conflict
    const next = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${created.id}`, { title: 'edited again', baseVersion: version + 1 });
    expect(next.status).toBe(200);
    expect(next.headers.get('x-prime-conflict')).toBeNull();
  });

  it('scheduling a backlog task via PATCH moves it to scheduled and renders once', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId, { deadlineAt: Date.parse('2026-12-20T23:59:00Z') });
    const patched = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${id}`, {
      startAt: Date.parse('2026-12-16T17:00:00Z'),
      endAt: Date.parse('2026-12-16T17:45:00Z'),
    });
    expect(patched.status).toBe(200);
    const body = patched.body as { status: string; version: number };
    expect(body.status).toBe('scheduled');
    expect(body.version).toBeGreaterThan(1);
    // the task must not render twice (scheduled query + deadline query)
    const cal = await api(app, s.cookie, 'GET', '/api/v1/calendar?from=2026-12-16&to=2026-12-20');
    const occurrences = (cal.body as { tasks: Array<{ id: string }> }).tasks.filter((t) => t.id === id);
    expect(occurrences.length).toBe(1);
  });

  it('rejects endAt <= startAt on PATCH and clears times back to unscheduled', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId);
    const start = Date.parse('2026-12-16T10:00:00Z');
    const bad = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${id}`, { startAt: start, endAt: start });
    expect(bad.status).toBe(422);
    const scheduled = await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/schedule`, {
      startAt: start,
      endAt: start + 3_600_000,
    });
    expect((scheduled.body as { status: string }).status).toBe('scheduled');
    const cleared = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${id}`, { startAt: null, endAt: null });
    expect((cleared.body as { status: string }).status).toBe('unscheduled');
  });

  it('completion time edits keep the reflection reason', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId, { estimateMin: 60 });
    await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/complete`, {
      finishedAt: Date.parse('2026-12-16T10:00:00Z'),
      startedAt: Date.parse('2026-12-16T09:00:00Z'),
      reflectionReason: 'underestimated',
    });
    const edited = await api(app, s.cookie, 'PATCH', `/api/v1/tasks/${id}`, {
      completion: { finishedAt: Date.parse('2026-12-16T10:30:00Z') },
    });
    expect(edited.status).toBe(200);
    const completion = (edited.body as { completion: { reflectionReason: string | null; finishedAt: number | null } }).completion;
    expect(completion.reflectionReason).toBe('underestimated');
    expect(completion.finishedAt).toBe(Date.parse('2026-12-16T10:30:00Z'));
  });

  it('idempotency key replays a task create', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const body = { id: newId(), spaceId, title: 'Idem task' };
    const key = '00000000-0000-7000-8000-000000000099';
    const first = await api(app, s.cookie, 'POST', '/api/v1/tasks', body, { 'Idempotency-Key': key });
    expect(first.status).toBe(200);
    const second = await api(app, s.cookie, 'POST', '/api/v1/tasks', { ...body, title: 'different' }, { 'Idempotency-Key': key });
    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    const all = await api(app, s.cookie, 'GET', '/api/v1/tasks?view=unscheduled');
    expect((all.body as unknown[]).length).toBe(1);
  });

  it('createTask rejects endAt <= startAt and half-scheduled inputs', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const start = Date.parse('2026-12-16T10:00:00Z');
    // endAt before startAt
    const inverted = await api(app, s.cookie, 'POST', '/api/v1/tasks', {
      id: newId(),
      spaceId,
      title: 'Inverted',
      startAt: start,
      endAt: start - 60_000,
    });
    expect(inverted.status).toBe(422);
    // startAt without endAt
    const half = await api(app, s.cookie, 'POST', '/api/v1/tasks', {
      id: newId(),
      spaceId,
      title: 'Half',
      startAt: start,
    });
    expect(half.status).toBe(422);
    // endAt without startAt
    const half2 = await api(app, s.cookie, 'POST', '/api/v1/tasks', {
      id: newId(),
      spaceId,
      title: 'Half2',
      endAt: start + 60_000,
    });
    expect(half2.status).toBe(422);
  });

  it('isolation: user B gets 404 on user A tasks; admin cannot read user data', async () => {
    await fresh();
    const s = await setupInstance(app);
    // user A owns the space and task
    const a = await registerUser(t, 'owner@example.com');
    const aSpace = await createSpace(app, a.cookie);
    const { id } = await createTask(app, a.cookie, aSpace);
    const b = await registerUser(t, 'intruder@example.com');
    expect((await api(app, b.cookie, 'GET', `/api/v1/tasks/${id}`)).status).toBe(404);
    expect((await api(app, s.cookie, 'GET', `/api/v1/tasks/${id}`)).status).toBe(404);
    expect((await api(app, b.cookie, 'POST', `/api/v1/tasks/${id}/schedule`, { startAt: 1, endAt: 2 })).status).toBe(404);
  });
});
