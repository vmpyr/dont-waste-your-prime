import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { newId } from '@prime/contracts';
import { createTestApp, setupInstance, type TestApp } from '../app.ts';
import { api, createTask, createSpace, registerUser } from './helpers.ts';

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

describe('spaces', () => {
  it('seeds a starter space and lists spaces with projects', async () => {
    await fresh();
    const s = await setupInstance(app);
    const res = await api(app, s.cookie, 'GET', '/api/v1/spaces');
    expect(res.status).toBe(200);
    const body = res.body as Array<Record<string, unknown>>;
    expect(body.length).toBe(1);
    expect(body[0]?.name).toBe('Personal');
    expect(body[0]?.projects).toEqual([]);
  });

  it('creates and patches a space; LWW conflict header on stale baseVersion', async () => {
    await fresh();
    const s = await setupInstance(app);
    const id = await createSpace(app, s.cookie, { name: 'Work' });
    const patched = await api(app, s.cookie, 'PATCH', `/api/v1/spaces/${id}`, { name: 'Work v2', weeklyTargetMin: 120 });
    expect(patched.status).toBe(200);
    expect((patched.body as { name: string }).name).toBe('Work v2');
    const conflict = await api(app, s.cookie, 'PATCH', `/api/v1/spaces/${id}`, { name: 'Work v3', baseVersion: 0 });
    expect(conflict.headers.get('x-prime-conflict')).toBe('overwritten');
  });

  it('archives and restores a space', async () => {
    await fresh();
    const s = await setupInstance(app);
    await api(app, s.cookie, 'GET', '/api/v1/spaces'); // seeds the starter space
    const id = await createSpace(app, s.cookie);
    const arch = await api(app, s.cookie, 'POST', `/api/v1/spaces/${id}/archive`, {});
    expect(arch.status).toBe(200);
    expect((arch.body as { archivedAt: number | null }).archivedAt).not.toBeNull();
    const list = await api(app, s.cookie, 'GET', '/api/v1/spaces');
    expect((list.body as unknown[]).length).toBe(1); // only Personal
    const archived = await api(app, s.cookie, 'GET', '/api/v1/spaces?archived=1');
    const archivedIds = (archived.body as Array<{ id: string }>).map((x) => x.id);
    expect(archivedIds).toContain(id);
    expect(archivedIds).not.toContain(undefined);
    expect((archived.body as unknown[]).length).toBe(1);
    const rest = await api(app, s.cookie, 'POST', `/api/v1/spaces/${id}/restore`, {});
    expect((rest.body as { archivedAt: number | null }).archivedAt).toBeNull();
  });

  it('deletes only archived spaces and cascades items', async () => {
    await fresh();
    const s = await setupInstance(app);
    const id = await createSpace(app, s.cookie);
    const blocked = await api(app, s.cookie, 'DELETE', `/api/v1/spaces/${id}`);
    expect(blocked.status).toBe(409);
    await api(app, s.cookie, 'POST', `/api/v1/spaces/${id}/archive`, {});
    await createTask(app, s.cookie, id);
    const del = await api(app, s.cookie, 'DELETE', `/api/v1/spaces/${id}`);
    expect(del.status).toBe(200);
    const tasks = await api(app, s.cookie, 'GET', '/api/v1/tasks?view=unscheduled');
    expect((tasks.body as unknown[]).length).toBe(0);
  });

  it('reorders spaces and rotates the ICS token', async () => {
    await fresh();
    const s = await setupInstance(app);
    const a = await createSpace(app, s.cookie, { sortOrder: 0 });
    const b = await createSpace(app, s.cookie, { sortOrder: 1 });
    const reorder = await api(app, s.cookie, 'POST', '/api/v1/spaces/reorder', { ids: [b, a] });
    expect(reorder.status).toBe(200);
    const list = await api(app, s.cookie, 'GET', '/api/v1/spaces');
    const order = (list.body as Array<{ id: string }>).filter((sp) => sp.id === a || sp.id === b).map((sp) => sp.id);
    expect(order).toEqual([b, a]);
    const rotate = await api(app, s.cookie, 'POST', `/api/v1/spaces/${a}/ics-token/rotate`, {});
    expect(rotate.status).toBe(200);
    expect((rotate.body as { icsToken: string }).icsToken.length).toBeGreaterThan(20);
  });

  it('projects are goal-only and fully CRUD-able', async () => {
    await fresh();
    const s = await setupInstance(app);
    const calendarSpace = await createSpace(app, s.cookie);
    const rejected = await api(app, s.cookie, 'POST', `/api/v1/spaces/${calendarSpace}/projects`, {
      id: newId(),
      name: 'Nope',
      color: 'red',
    });
    expect(rejected.status).toBe(422);

    const goal = await createSpace(app, s.cookie, { kind: 'goal', name: 'Exam' });
    const proj = await api(app, s.cookie, 'POST', `/api/v1/spaces/${goal}/projects`, {
      id: newId(),
      name: 'Math',
      color: 'green',
      weeklyTargetMin: 300,
    });
    expect(proj.status).toBe(200);
    const projectId = (proj.body as { id: string }).id;
    const patched = await api(app, s.cookie, 'PATCH', `/api/v1/projects/${projectId}`, { name: 'Math 2' });
    expect((patched.body as { name: string }).name).toBe('Math 2');
    const del = await api(app, s.cookie, 'DELETE', `/api/v1/projects/${projectId}`);
    expect(del.status).toBe(200);
    const spaces = await api(app, s.cookie, 'GET', '/api/v1/spaces');
    const goalSpace = (spaces.body as Array<{ id: string; projects: unknown[] }>).find((x) => x.id === goal);
    expect(goalSpace?.projects.length).toBe(0);
  });

  it('POST /projects/:id/restore revives a soft-deleted project and 404s otherwise', async () => {
    await fresh();
    const s = await setupInstance(app);
    const goal = await createSpace(app, s.cookie, { kind: 'goal', name: 'Exam' });
    const proj = await api(app, s.cookie, 'POST', `/api/v1/spaces/${goal}/projects`, {
      id: newId(),
      name: 'Math',
      color: 'green',
    });
    const projectId = (proj.body as { id: string }).id;
    // restoring a live (non-deleted) project 404s
    expect((await api(app, s.cookie, 'POST', `/api/v1/projects/${projectId}/restore`, {})).status).toBe(404);

    await api(app, s.cookie, 'DELETE', `/api/v1/projects/${projectId}`);
    const restored = await api(app, s.cookie, 'POST', `/api/v1/projects/${projectId}/restore`, {});
    expect(restored.status).toBe(200);
    const body = restored.body as { id: string };
    expect(body.id).toBe(projectId);

    // the project is visible again in its goal space
    const spaces = await api(app, s.cookie, 'GET', '/api/v1/spaces');
    const goalSpace = (spaces.body as Array<{ id: string; projects: unknown[] }>).find((x) => x.id === goal);
    expect(goalSpace?.projects.length).toBe(1);

    // isolation: another user cannot restore it
    const b = await registerUser(t);
    expect((await api(app, b.cookie, 'POST', `/api/v1/projects/${projectId}/restore`, {})).status).toBe(404);
  });

  it('isolation: user B cannot see or touch user A spaces', async () => {
    await fresh();
    const s = await setupInstance(app);
    const id = await createSpace(app, s.cookie);
    const b = await registerUser(t);
    const res = await api(app, b.cookie, 'GET', `/api/v1/spaces/${id}`);
    expect(res.status).toBe(404);
    const patch = await api(app, b.cookie, 'PATCH', `/api/v1/spaces/${id}`, { name: 'hacked' });
    expect(patch.status).toBe(404);
  });

  it('admin cannot read user data through the API', async () => {
    await fresh();
    const s = await setupInstance(app);
    const id = await createSpace(app, s.cookie);
    const b = await registerUser(t);
    const adminRes = await api(app, s.cookie, 'GET', `/api/v1/spaces/${id}`);
    expect(adminRes.status).toBe(404);
    void b;
  });
});

describe('targets', () => {
  it('computes weekly done/planned/target per space and project', async () => {
    await fresh();
    const s = await setupInstance(app);
    const week = '2026-12-14'; // Monday
    const goal = await createSpace(app, s.cookie, { kind: 'goal', name: 'Exam', weeklyTargetMin: 600 });
    const proj = await api(app, s.cookie, 'POST', `/api/v1/spaces/${goal}/projects`, {
      id: newId(),
      name: 'Math',
      color: 'green',
      weeklyTargetMin: 300,
    });
    const projectId = (proj.body as { id: string }).id;

    // done task inside the week (finished Mon 10:00, actual 90m)
    const done = await createTask(app, s.cookie, goal, { projectId });
    const completed = await api(app, s.cookie, 'POST', `/api/v1/tasks/${done.id}/complete`, {
      finishedAt: Date.parse('2026-12-14T10:00:00Z'),
      startedAt: Date.parse('2026-12-14T08:30:00Z'),
    });
    expect(completed.status).toBe(200);
    // planned task started Tue in week
    const planned = await createTask(app, s.cookie, goal);
    const scheduled = await api(app, s.cookie, 'POST', `/api/v1/tasks/${planned.id}/schedule`, {
      startAt: Date.parse('2026-12-15T09:00:00Z'),
      endAt: Date.parse('2026-12-15T10:30:00Z'),
    });
    expect(scheduled.status).toBe(200);
    const res = await api(app, s.cookie, 'GET', `/api/v1/targets?week=${week}`);
    expect(res.status).toBe(200);
    const body = res.body as { week: string; spaces: Array<{ spaceId: string; done: number; planned: number; target: number | null; projects: Array<{ projectId: string; done: number; planned: number; target: number | null }> }> };
    expect(body.week).toBe(week);
    const goalTarget = body.spaces.find((x) => x.spaceId === goal);
    expect(goalTarget?.done).toBe(90);
    // planned = both the done task and the scheduled task started this week
    expect(goalTarget?.planned).toBe(180);
    expect(goalTarget?.target).toBe(600);
    expect(goalTarget?.projects[0]?.done).toBe(90);
    expect(goalTarget?.projects[0]?.planned).toBe(90);
    expect(goalTarget?.projects[0]?.target).toBe(300);
  });
});
