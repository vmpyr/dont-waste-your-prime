import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { newId } from '@prime/contracts';
import { createTestApp, setupInstance, type TestApp } from '../app.ts';
import { api, createSpace, createTask, registerUser } from './helpers.ts';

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

describe('timer', () => {
  it('starts a timer, reports it running, stops and discards', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId);

    const started = await api(app, s.cookie, 'POST', '/api/v1/timer/start', { taskId: id });
    expect(started.status).toBe(200);
    expect((started.body as { taskId: string; source: string }).source).toBe('timer');
    const state = await api(app, s.cookie, 'GET', '/api/v1/timer');
    const running = state.body as { task: { id: string; status: string } | null; entry: { id: string } | null };
    expect(running.task?.id).toBe(id);
    expect(running.task?.status).toBe('in_progress');
    expect(running.entry).not.toBeNull();

    const stopped = await api(app, s.cookie, 'POST', '/api/v1/timer/stop', { notDone: true });
    expect(stopped.status).toBe(200);
    expect((stopped.body as { endAt: number | null }).endAt).not.toBeNull();
    const empty = await api(app, s.cookie, 'GET', '/api/v1/timer');
    expect((empty.body as { entry: unknown }).entry).toBeNull();

    const again = await api(app, s.cookie, 'POST', '/api/v1/timer/start', { taskId: id });
    expect(again.status).toBe(200);
    const discarded = await api(app, s.cookie, 'POST', '/api/v1/timer/discard', {});
    expect(discarded.status).toBe(200);
    const empty2 = await api(app, s.cookie, 'GET', '/api/v1/timer');
    expect((empty2.body as { entry: unknown }).entry).toBeNull();
  });

  it('only one running timer per user — starting another closes the first', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const a = await createTask(app, s.cookie, spaceId);
    const b = await createTask(app, s.cookie, spaceId);
    await api(app, s.cookie, 'POST', '/api/v1/timer/start', { taskId: a.id });
    await api(app, s.cookie, 'POST', '/api/v1/timer/start', { taskId: b.id });
    const state = await api(app, s.cookie, 'GET', '/api/v1/timer');
    const running = state.body as { task: { id: string } | null };
    expect(running.task?.id).toBe(b.id);
  });

  it('starting a timer on an unscheduled task places it at floor(now, 5m)', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId, { estimateMin: 60 });
    const now = Date.parse('2026-12-16T10:07:00Z');
    t.clock.set(now);
    await api(app, s.cookie, 'POST', '/api/v1/timer/start', { taskId: id });
    const state = await api(app, s.cookie, 'GET', '/api/v1/timer');
    const task = (state.body as { task: { startAt: number; endAt: number } }).task;
    expect(task.startAt).toBe(Date.parse('2026-12-16T10:05:00Z'));
    expect(task.endAt).toBe(Date.parse('2026-12-16T11:05:00Z'));
  });

  it('manual time entries CRUD', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId);
    const created = await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/time-entries`, {
      startAt: Date.parse('2026-12-16T09:00:00Z'),
      endAt: Date.parse('2026-12-16T09:45:00Z'),
    });
    expect(created.status).toBe(200);
    const entryId = (created.body as { id: string }).id;
    const patched = await api(app, s.cookie, 'PATCH', `/api/v1/time-entries/${entryId}`, { endAt: Date.parse('2026-12-16T10:00:00Z') });
    expect((patched.body as { endAt: number }).endAt).toBe(Date.parse('2026-12-16T10:00:00Z'));
    const detail = await api(app, s.cookie, 'GET', `/api/v1/tasks/${id}`);
    expect((detail.body as { timeEntries: unknown[] }).timeEntries.length).toBe(1);
    const del = await api(app, s.cookie, 'DELETE', `/api/v1/time-entries/${entryId}`);
    expect(del.status).toBe(200);
    const detail2 = await api(app, s.cookie, 'GET', `/api/v1/tasks/${id}`);
    expect((detail2.body as { timeEntries: unknown[] }).timeEntries.length).toBe(0);
  });

  it('discarding a timer restores a scheduled task to scheduled', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId);
    const start = Date.parse('2026-12-16T15:00:00Z');
    await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/schedule`, { startAt: start, endAt: start + 3_600_000 });
    await api(app, s.cookie, 'POST', '/api/v1/timer/start', { taskId: id });
    let state = await api(app, s.cookie, 'GET', '/api/v1/timer');
    expect((state.body as { task: { status: string } | null }).task?.status).toBe('in_progress');
    await api(app, s.cookie, 'POST', '/api/v1/timer/discard', {});
    state = await api(app, s.cookie, 'GET', '/api/v1/timer');
    expect((state.body as { entry: unknown }).entry).toBeNull();
    const detail = await api(app, s.cookie, 'GET', `/api/v1/tasks/${id}`);
    const task = (detail.body as { task: { status: string; startAt: number; endAt: number } }).task;
    expect(task.status).toBe('scheduled');
    expect(task.startAt).toBe(start);
  });

  it('discarding a timer on an unscheduled task restores unscheduled and clears the backfilled slot', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId, { estimateMin: 60 });
    const now = Date.parse('2026-12-16T10:07:00Z');
    t.clock.set(now);
    await api(app, s.cookie, 'POST', '/api/v1/timer/start', { taskId: id });
    await api(app, s.cookie, 'POST', '/api/v1/timer/discard', {});
    const detail = await api(app, s.cookie, 'GET', `/api/v1/tasks/${id}`);
    const task = (detail.body as { task: { status: string; startAt: number | null; endAt: number | null } }).task;
    expect(task.status).toBe('unscheduled');
    expect(task.startAt).toBeNull();
    expect(task.endAt).toBeNull();
  });

  it('starting a timer closes and restores the previous running task', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const a = await createTask(app, s.cookie, spaceId);
    const b = await createTask(app, s.cookie, spaceId);
    const start = Date.parse('2026-12-16T13:00:00Z');
    await api(app, s.cookie, 'POST', `/api/v1/tasks/${a.id}/schedule`, { startAt: start, endAt: start + 3_600_000 });
    await api(app, s.cookie, 'POST', '/api/v1/timer/start', { taskId: a.id });
    await api(app, s.cookie, 'POST', '/api/v1/timer/start', { taskId: b.id });
    const state = await api(app, s.cookie, 'GET', '/api/v1/timer');
    expect((state.body as { task: { id: string; status: string } | null }).task?.id).toBe(b.id);
    const ad = await api(app, s.cookie, 'GET', `/api/v1/tasks/${a.id}`);
    expect((ad.body as { task: { status: string } }).task.status).toBe('scheduled');
    const bd = await api(app, s.cookie, 'GET', `/api/v1/tasks/${b.id}`);
    expect((bd.body as { task: { status: string } }).task.status).toBe('in_progress');
  });

  it('PATCH /time-entries/:id persists startAt updates', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId);
    const created = await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/time-entries`, {
      startAt: Date.parse('2026-12-16T09:00:00Z'),
      endAt: Date.parse('2026-12-16T09:45:00Z'),
    });
    const entryId = (created.body as { id: string }).id;
    const newStart = Date.parse('2026-12-16T08:30:00Z');
    const patched = await api(app, s.cookie, 'PATCH', `/api/v1/time-entries/${entryId}`, { startAt: newStart });
    expect(patched.status).toBe(200);
    expect((patched.body as { startAt: number }).startAt).toBe(newStart);
    const detail = await api(app, s.cookie, 'GET', `/api/v1/tasks/${id}`);
    expect((detail.body as { timeEntries: Array<{ startAt: number }> }).timeEntries[0]?.startAt).toBe(newStart);
  });

  it('POST /tasks/:id/time-entries honors an optional client id', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId);
    const clientId = newId();
    const created = await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/time-entries`, {
      id: clientId,
      startAt: Date.parse('2026-12-16T09:00:00Z'),
      endAt: Date.parse('2026-12-16T09:45:00Z'),
    });
    expect(created.status).toBe(200);
    expect((created.body as { id: string }).id).toBe(clientId);
  });

  it('rejects invalid manual entries and cross-user access', async () => {
    await fresh();
    const s = await setupInstance(app);
    const spaceId = await createSpace(app, s.cookie);
    const { id } = await createTask(app, s.cookie, spaceId);
    const bad = await api(app, s.cookie, 'POST', `/api/v1/tasks/${id}/time-entries`, {
      startAt: Date.parse('2026-12-16T10:00:00Z'),
      endAt: Date.parse('2026-12-16T09:00:00Z'),
    });
    expect(bad.status).toBe(422);
    const b = await registerUser(t);
    const foreign = await api(app, b.cookie, 'POST', `/api/v1/timer/start`, { taskId: id });
    expect(foreign.status).toBe(404);
  });
});
