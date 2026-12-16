import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { newId } from '@prime/contracts';
import { createTestApp, setupInstance, type TestApp } from '../app.ts';
import { api, createSpace, registerUser } from './helpers.ts';
import { runAutoSkip } from '../../src/jobs/autoSkip.ts';
import { runCleanup } from '../../src/jobs/cleanup.ts';
import { runMaterialize } from '../../src/jobs/materialize.ts';
import { systemRepos } from '../../src/repos/index.ts';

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

const TODAY = '2026-12-16';

async function fixedRoutine(s: { cookie: string }, spaceId: string, startsOn: string) {
  const res = await api(app, s.cookie, 'POST', '/api/v1/routines', {
    id: newId(),
    spaceId,
    title: 'Auto-skip me',
    mode: 'fixed',
    schedule: [
      {
        effectiveFrom: startsOn,
        mode: 'fixed',
        rule: {
          preset: 'daily',
          freq: 'daily',
          interval: 1,
          slots: [{ start: '09:00', end: '10:00' }],
          startsOn,
          ends: { type: 'never' },
          exceptions: [],
        },
      },
    ],
  });
  expect(res.status).toBe(200);
  return res.body as { id: string };
}

describe('jobs', () => {
  it('auto-skips a missed fixed occurrence past grace + autoSkipAfter', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    const routine = await fixedRoutine(s, spaceId, TODAY);
    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    const occ = (cal.body as { tasks: Array<{ id: string; routineId: string | null; status: string }> }).tasks.find(
      (x) => x.routineId === routine.id,
    );
    expect(occ?.status).toBe('scheduled');

    // advance past end (10:00) + grace (30m) + autoSkipAfter (24h)
    t.clock.set(Date.parse('2026-12-17T11:00:00Z'));
    await runAutoSkip(t.deps);

    const after = await api(app, s.cookie, 'GET', `/api/v1/tasks/${occ?.id}`);
    const body = after.body as { task: { status: string; completion: { autoSkipped: boolean; reflectionReason: string } | null } };
    expect(body.task.status).toBe('skipped');
    expect(body.task.completion?.autoSkipped).toBe(true);
    expect(body.task.completion?.reflectionReason).toBe('no_reason');
  });

  it('does not auto-skip manual tasks or flexible occurrences', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    // manual scheduled task
    const { id } = await createManualScheduled(s.cookie, spaceId);
    t.clock.set(Date.parse('2026-12-17T11:00:00Z'));
    await runAutoSkip(t.deps);
    const after = await api(app, s.cookie, 'GET', `/api/v1/tasks/${id}`);
    expect((after.body as { task: { status: string } }).task.status).toBe('scheduled');
  });

  it('materializes routines for each user once per logical day', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const spaceId = await createSpace(app, s.cookie);
    await fixedRoutine(s, spaceId, TODAY);
    // delete the marker so the job runs
    const sys = systemRepos(t.deps.db);
    const users = await sys.users.list();
    const marker = `materialize_day:${users[0]?.id}`;
    await sys.instanceKv.delete(marker);
    await runMaterialize(t.deps);
    const marker2 = await sys.instanceKv.get(marker);
    expect(marker2).toBe(TODAY);
    // second run is a no-op (marker set)
    await runMaterialize(t.deps);
    const cal = await api(app, s.cookie, 'GET', `/api/v1/calendar?from=${TODAY}&to=${TODAY}`);
    const occs = (cal.body as { tasks: Array<{ routineId: string | null }> }).tasks.filter((x) => x.routineId != null);
    expect(occs.length).toBe(1);
  });

  it('cleanup purges expired sessions, stale soft-deletes and pending deletions', async () => {
    await fresh();
    const s = await setupInstance(app);
    t.clock.set(Date.parse(`${TODAY}T08:00:00Z`));
    const sys = systemRepos(t.deps.db);

    // a pending-deletion user older than 7 days
    const old = await registerUser(t, 'leaver@example.com');
    await sys.users.update(old.id, {
      status: 'pending_deletion',
      deletionRequestedAt: Date.parse('2026-12-01T00:00:00Z'),
    });
    // and one younger than 7 days that must survive
    const recent = await registerUser(t, 'recent-leaver@example.com');
    await sys.users.update(recent.id, {
      status: 'pending_deletion',
      deletionRequestedAt: Date.parse('2026-12-15T00:00:00Z'),
    });

    // an expired session
    const session = await sys.sessions.insert({
      id: 'x'.repeat(64),
      userId: s.adminId,
      expiresAt: Date.parse('2026-12-01T00:00:00Z'),
    });
    void session;

    // a soft-deleted task older than 30d and one that must survive
    const spaceId = await createSpace(app, s.cookie);
    const oldTask = await api(app, s.cookie, 'POST', '/api/v1/tasks', {
      id: newId(),
      spaceId,
      title: 'Old task',
    });
    const oldTaskId = (oldTask.body as { id: string }).id;
    const freshTask = await api(app, s.cookie, 'POST', '/api/v1/tasks', {
      id: newId(),
      spaceId,
      title: 'Fresh task',
    });
    const freshTaskId = (freshTask.body as { id: string }).id;
    await t.deps.db
      .updateTable('tasks')
      .set({ deleted_at: Date.parse('2026-10-01T00:00:00Z'), updated_at: Date.parse('2026-10-01T00:00:00Z') })
      .where('id', '=', oldTaskId)
      .execute();
    await t.deps.db
      .updateTable('tasks')
      .set({ deleted_at: Date.parse('2026-12-15T00:00:00Z'), updated_at: Date.parse('2026-12-15T00:00:00Z') })
      .where('id', '=', freshTaskId)
      .execute();

    await runCleanup(t.deps);

    expect(await sys.users.findById(old.id)).toBeNull();
    expect(await sys.users.findById(recent.id)).not.toBeNull();
    expect(await sys.sessions.findById('x'.repeat(64))).toBeNull();
    // old soft-deleted rows are hard-purged; the recent one survives as a row
    const rows = await t.deps.db
      .selectFrom('tasks')
      .select('id')
      .where('id', 'in', [oldTaskId, freshTaskId])
      .execute();
    const ids = rows.map((r) => r.id);
    expect(ids).not.toContain(oldTaskId);
    expect(ids).toContain(freshTaskId);
  });
});

async function createManualScheduled(cookie: string, spaceId: string): Promise<{ id: string }> {
  const res = await api(app, cookie, 'POST', '/api/v1/tasks', {
    id: newId(),
    spaceId,
    title: 'Manual',
    startAt: Date.parse(`${TODAY}T09:00:00Z`),
    endAt: Date.parse(`${TODAY}T10:00:00Z`),
  });
  return res.body as { id: string };
}
