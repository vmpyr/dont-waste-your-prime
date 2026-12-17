import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { newId } from '@prime/contracts';
import { repos, systemRepos } from '../../src/repos/index.ts';
import { createPat, createTestApp, type TestApp } from '../app.ts';

// Cross-tenant body references: every FK id that arrives in a create/patch
// body must resolve to the caller's own row (404 otherwise), a project must
// belong to the given/current space, and client-id collisions must surface as
// a generic 409 — never a 500 existence oracle. Both users are inserted and
// authenticated directly (PAT) so the suite does not depend on the boot-time
// setup flow.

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

function repo(userId: string) {
  return repos({ db: t.db.db, userId });
}

async function user(name: string, role: 'admin' | 'user' = 'user'): Promise<{ id: string; token: string }> {
  const u = await systemRepos(t.db.db).users.insert({
    email: `${name}-${Date.now()}-${Math.random()}@example.com`,
    name,
    passwordHash: 'x',
    role,
  });
  return { id: u.id, token: await createPat(t.db, u.id, 'rw') };
}

async function jsonRequest(
  token: string,
  method: string,
  path: string,
  payload?: Record<string, unknown>,
): Promise<{ status: number; body: unknown }> {
  const res = await app.request(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => undefined) };
}

async function spaceFor(token: string): Promise<string> {
  const res = await jsonRequest(token, 'POST', '/api/v1/spaces', {
    id: newId(),
    kind: 'calendar',
    name: 'B space',
    color: 'blue',
    icon: 'inbox',
  });
  expect(res.status).toBe(200);
  return (res.body as { id: string }).id;
}

async function goalSpaceFor(token: string): Promise<string> {
  const res = await jsonRequest(token, 'POST', '/api/v1/spaces', {
    id: newId(),
    kind: 'goal',
    name: 'B goals',
    color: 'green',
    icon: 'target',
  });
  expect(res.status).toBe(200);
  return (res.body as { id: string }).id;
}

async function createTaskFor(token: string, spaceId: string): Promise<string> {
  const res = await jsonRequest(token, 'POST', '/api/v1/tasks', {
    id: newId(),
    spaceId,
    title: 'B task',
  });
  expect(res.status).toBe(200);
  return (res.body as { id: string }).id;
}

async function createProjectFor(token: string, spaceId: string, name: string): Promise<string> {
  const res = await jsonRequest(token, 'POST', `/api/v1/spaces/${spaceId}/projects`, {
    id: newId(),
    name,
    color: 'blue',
    visible: true,
  });
  expect(res.status).toBe(200);
  return (res.body as { id: string }).id;
}

function routineInsert(spaceId: string, title: string): import('../../src/repos/routines.ts').RoutineInsert {
  return {
    spaceId,
    title,
    mode: 'fixed',
    schedule: [
      {
        effectiveFrom: '2026-12-16',
        mode: 'fixed',
        rule: {
          preset: 'daily',
          freq: 'daily',
          interval: 1,
          slots: [{ start: '09:00', end: '10:00' }],
          startsOn: '2026-12-16',
          ends: { type: 'never' },
          exceptions: [],
        },
      },
    ],
  };
}

/** User A's seeded data: calendar + goal spaces, project, task, event, routine, channel. */
async function seedA(userId: string) {
  const spaceId = await repo(userId).spaces.insert({ kind: 'calendar', name: 'A calendar', color: 'blue', icon: 'calendar' }).then((s) => s.id);
  const goalId = await repo(userId).spaces.insert({ kind: 'goal', name: 'A goals', color: 'green', icon: 'target' }).then((s) => s.id);
  const projectId = await repo(userId).spaces.projects().insert({ spaceId: goalId, name: 'A project', color: 'blue', visible: true }).then((p) => p.id);
  const taskId = await repo(userId).tasks.insert({ spaceId, title: 'A task', estimateMin: 60 }).then((r) => r.id);
  const eventId = await repo(userId)
    .events.insert({
      spaceId,
      title: 'A event',
      allDay: false,
      floating: false,
      busy: true,
      tz: 'UTC',
      startAt: Date.parse('2026-12-20T10:00:00Z'),
      endAt: Date.parse('2026-12-20T11:00:00Z'),
    })
    .then((e) => e.id);
  const routineId = await repo(userId).routines.insert(routineInsert(spaceId, 'A routine')).then((r) => r.id);
  const channelId = await repo(userId).notificationChannels.insert({ kind: 'webpush', name: 'A push', config: '{}' }).then((c) => c.id);
  return { spaceId, goalId, projectId, task: taskId, event: eventId, routine: routineId, channel: channelId };
}

describe('body-reference ownership', () => {
  it('rejects task create/patch referencing another user’s space or a non-matching project', async () => {
    await fresh();
    const a = await user('A', 'admin');
    const b = await user('B');
    const seeded = await seedA(a.id);
    const bSpace = await spaceFor(b.token);
    const b2Space = await spaceFor(b.token);

    // B's own space + A's project → 404, no row written.
    const res1 = await jsonRequest(b.token, 'POST', '/api/v1/tasks', {
      id: newId(),
      spaceId: bSpace,
      projectId: seeded.projectId,
      title: 'hijack',
    });
    expect(res1.status).toBe(404);
    expect((await repo(b.id).tasks.list()).length).toBe(0);

    // A's space → 404.
    const res2 = await jsonRequest(b.token, 'POST', '/api/v1/tasks', {
      id: newId(),
      spaceId: seeded.spaceId,
      title: 'hijack',
    });
    expect(res2.status).toBe(404);

    // A valid B task exists; patching to A's space → 404 and B's row untouched.
    const bTask = await createTaskFor(b.token, bSpace);
    const patched = await jsonRequest(b.token, 'PATCH', `/api/v1/tasks/${bTask}`, { spaceId: seeded.spaceId });
    expect(patched.status).toBe(404);
    const after = await repo(b.id).tasks.find(bTask);
    expect(after?.spaceId).toBe(bSpace);

    // B's own project in a *different* space than the task's space → 404.
    const bGoal = await goalSpaceFor(b.token);
    const bProject = await createProjectFor(b.token, bGoal, 'B proj');
    const res3 = await jsonRequest(b.token, 'POST', '/api/v1/tasks', {
      id: newId(),
      spaceId: b2Space,
      projectId: bProject,
      title: 'cross-space',
    });
    expect(res3.status).toBe(404);
    expect((await repo(b.id).tasks.list()).length).toBe(1); // only the valid one
  });

  it('rejects event create/patch referencing another user’s space/project', async () => {
    await fresh();
    const a = await user('A', 'admin');
    const b = await user('B');
    const seeded = await seedA(a.id);
    const bSpace = await spaceFor(b.token);

    const res1 = await jsonRequest(b.token, 'POST', '/api/v1/events', {
      id: newId(),
      spaceId: seeded.spaceId,
      title: 'hijack',
      tz: 'UTC',
      startAt: Date.parse('2026-12-20T10:00:00Z'),
      endAt: Date.parse('2026-12-20T11:00:00Z'),
    });
    expect(res1.status).toBe(404);
    expect((await repo(b.id).events.list()).length).toBe(0);

    const evRes = await jsonRequest(b.token, 'POST', '/api/v1/events', {
      id: newId(),
      spaceId: bSpace,
      title: 'B event',
      tz: 'UTC',
      startAt: Date.parse('2026-12-21T10:00:00Z'),
      endAt: Date.parse('2026-12-21T11:00:00Z'),
    });
    expect(evRes.status).toBe(200);
    const evId = (evRes.body as { id: string }).id;
    const res2 = await jsonRequest(b.token, 'PATCH', `/api/v1/events/${evId}`, { projectId: seeded.projectId });
    expect(res2.status).toBe(404);
    const after = await repo(b.id).events.find(evId);
    expect(after?.projectId).toBeNull();
  });

  it('rejects routine create/patch referencing another user’s space', async () => {
    await fresh();
    const a = await user('A', 'admin');
    const b = await user('B');
    const seeded = await seedA(a.id);
    const bSpace = await spaceFor(b.token);

    const res1 = await jsonRequest(b.token, 'POST', '/api/v1/routines', { id: newId(), ...routineInsert(seeded.spaceId, 'hijack') });
    expect(res1.status).toBe(404);
    expect((await repo(b.id).routines.list()).length).toBe(0);

    const bRoutineRes = await jsonRequest(b.token, 'POST', '/api/v1/routines', { id: newId(), ...routineInsert(bSpace, 'B routine') });
    expect(bRoutineRes.status).toBe(200);
    const bRoutine = (bRoutineRes.body as { id: string }).id;
    const res2 = await jsonRequest(b.token, 'PATCH', `/api/v1/routines/${bRoutine}`, { spaceId: seeded.spaceId });
    expect(res2.status).toBe(404);
  });

  it('rejects suggestion rejection and time entries pointing at another user’s task', async () => {
    await fresh();
    const a = await user('A', 'admin');
    const b = await user('B');
    const seeded = await seedA(a.id);

    const rej = await jsonRequest(b.token, 'POST', '/api/v1/suggest/reject', {
      taskId: seeded.task,
      startAt: Date.parse('2026-12-20T10:00:00Z'),
      endAt: Date.parse('2026-12-20T11:00:00Z'),
    });
    expect(rej.status).toBe(404);
    expect((await repo(b.id).suggestionRejections.list()).length).toBe(0);

    const entry = await jsonRequest(b.token, 'POST', `/api/v1/tasks/${seeded.task}/time-entries`, {
      startAt: Date.parse('2026-12-20T10:00:00Z'),
      endAt: Date.parse('2026-12-20T11:00:00Z'),
    });
    expect(entry.status).toBe(404);
  });

  it('validates reminder rule channel ids against the caller’s own channels', async () => {
    await fresh();
    const a = await user('A', 'admin');
    const b = await user('B');
    const seeded = await seedA(a.id);
    const bSpace = await spaceFor(b.token);

    const rule = {
      id: 'r1',
      anchor: 'start',
      offsetMin: 10,
      channels: [seeded.channel],
      allowAtNight: false,
    };
    const res = await jsonRequest(b.token, 'POST', '/api/v1/tasks', {
      id: newId(),
      spaceId: bSpace,
      title: 'foreign channel',
      reminders: [rule],
    });
    expect(res.status).toBe(404);
    expect((await repo(b.id).tasks.list()).length).toBe(0);

    // B's own channel passes and the task is stored.
    const bChannel = await repo(b.id).notificationChannels.insert({
      kind: 'webpush',
      name: 'B push',
      config: '{}',
    });
    const ok = await jsonRequest(b.token, 'POST', '/api/v1/tasks', {
      id: newId(),
      spaceId: bSpace,
      title: 'own channel',
      reminders: [{ ...rule, channels: [bChannel.id] }],
    });
    expect(ok.status).toBe(200);
  });

  it('plan accept skips tasks that are not the caller’s', async () => {
    await fresh();
    const a = await user('A', 'admin');
    const b = await user('B');
    const seeded = await seedA(a.id);
    const bSpace = await spaceFor(b.token);
    const bTask = await createTaskFor(b.token, bSpace);

    const at = Date.parse('2026-12-21T10:00:00Z');
    const res = await jsonRequest(b.token, 'POST', '/api/v1/plan/accept', {
      placements: [
        { taskId: seeded.task, startAt: at, endAt: at + 3600000 },
        { taskId: bTask, startAt: at, endAt: at + 3600000 },
      ],
    });
    expect(res.status).toBe(200);
    const aTask = await repo(a.id).tasks.find(seeded.task);
    expect(aTask?.status).toBe('unscheduled'); // untouched
    const bDone = await repo(b.id).tasks.find(bTask);
    expect(bDone?.status).toBe('scheduled');
  });

  it('maps a cross-user primary-key collision to a generic 409 (no oracle)', async () => {
    await fresh();
    const a = await user('A', 'admin');
    const b = await user('B');
    const seeded = await seedA(a.id);
    const bSpace = await spaceFor(b.token);

    // User A already owns a task with id `clash` — B reusing it is a PK collision.
    const clash = newId();
    await repo(a.id).tasks.insert({ id: clash, spaceId: seeded.spaceId, title: 'A clash', estimateMin: 60 });
    const weRes = await jsonRequest(b.token, 'POST', '/api/v1/tasks', {
      id: clash,
      spaceId: bSpace,
      title: 'clash',
    });
    expect(weRes.status).toBe(409);
    expect((weRes.body as { error: { code: string } }).error.code).toBe('conflict');

    // Same story for a block id that belongs to user A.
    const blockClash = newId();
    await repo(a.id).blocks.insert({
      id: blockClash,
      kind: 'explicit',
      name: 'A block',
      weekdays: [1],
      start: '10:00',
      end: '11:00',
      source: 'manual',
    });
    const bRes = await jsonRequest(b.token, 'POST', '/api/v1/blocks', {
      id: blockClash,
      kind: 'explicit',
      name: 'B block',
      weekdays: [1],
      start: '10:00',
      end: '11:00',
    });
    expect(bRes.status).toBe(409);
    expect((bRes.body as { error: { code: string } }).error.code).toBe('conflict');

    // Re-using the caller's own id also 409s — "mine" and "theirs" look identical.
    const mine = newId();
    await repo(b.id).tasks.insert({ id: mine, spaceId: bSpace, title: 'pre-existing', estimateMin: 60 });
    const again = await jsonRequest(b.token, 'POST', '/api/v1/tasks', {
      id: mine,
      spaceId: bSpace,
      title: 'again',
    });
    expect(again.status).toBe(409);
  });

  it("A deleting their archived space does not touch B's data", async () => {
    await fresh();
    const a = await user('A', 'admin');
    const b = await user('B');
    const seeded = await seedA(a.id);
    const bSpace = await spaceFor(b.token);
    const bTask = await createTaskFor(b.token, bSpace);
    await repo(b.id).tasks.insert({ spaceId: bSpace, title: 'B other', estimateMin: 60 });

    const arc = await jsonRequest(a.token, 'POST', `/api/v1/spaces/${seeded.spaceId}/archive`, {});
    expect(arc.status).toBe(200);
    const del = await jsonRequest(a.token, 'DELETE', `/api/v1/spaces/${seeded.spaceId}`, undefined);
    expect(del.status).toBe(200);

    const remaining = await repo(b.id).tasks.find(bTask);
    expect(remaining?.spaceId).toBe(bSpace);
    expect((await repo(b.id).tasks.list()).length).toBe(2);
  });
});
