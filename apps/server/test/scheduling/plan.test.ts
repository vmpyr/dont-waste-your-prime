import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import type { PlanProposal, PlanUnfit } from '@prime/contracts';
import { toInstant } from '@prime/core';
import { createTestApp, createPat, setupInstance, type TestApp } from '../app.ts';
import { authHeaders, NOW, repo, seedBusyEvent, seedSpace, seedTask } from './seed.ts';

let app: Hono;
let t: TestApp;

async function fresh(): Promise<TestApp> {
  t = await createTestApp();
  app = t.app;
  t.clock.set(NOW);
  return t;
}

afterEach(async () => {
  await t?.close();
});

interface PlanResponse {
  proposals: PlanProposal[];
  unfit: PlanUnfit[];
}

async function plan(token: string, body: Record<string, unknown>): Promise<PlanResponse> {
  const res = await app.request('/api/v1/plan', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  expect(res.status).toBe(200);
  return (await res.json()) as PlanResponse;
}

describe('POST /plan + /plan/accept', () => {
  it('proposes backlog tasks, accept persists them, and the next plan excludes them', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const space = await seedSpace(t, s.adminId);
    const t1 = await seedTask(t, s.adminId, space.id, { title: 't1', estimateMin: 60, priority: 1 });
    const t2 = await seedTask(t, s.adminId, space.id, { title: 't2', estimateMin: 45, priority: 2 });
    await seedBusyEvent(t, s.adminId, space.id, toInstant('2026-12-17', '09:00', 'UTC'), toInstant('2026-12-17', '10:00', 'UTC'));

    const first = await plan(token, { scope: 'week' });
    expect(first.unfit).toHaveLength(0);
    const ids = first.proposals.map((p) => p.taskId);
    expect(ids).toContain(t1.id);
    expect(ids).toContain(t2.id);

    // accept every proposal
    const acceptRes = await app.request('/api/v1/plan/accept', {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({ placements: first.proposals.map((p) => ({ taskId: p.taskId, startAt: p.startAt, endAt: p.endAt })) }),
    });
    expect(acceptRes.status).toBe(200);
    expect((await acceptRes.json()) as { ok: boolean }).toEqual({ ok: true });

    // persisted: scheduled with the proposed interval + activity
    const r = repo(t, s.adminId);
    const got1 = await r.tasks.find(t1.id);
    expect(got1?.status).toBe('scheduled');
    const prop1 = first.proposals.find((p) => p.taskId === t1.id);
    expect(got1?.startAt).toBe(prop1?.startAt);
    expect(got1?.endAt).toBe(prop1?.endAt);
    const activity = await r.taskActivity.listForTask(t1.id);
    expect(activity.some((a) => a.kind === 'scheduled')).toBe(true);

    // second plan no longer includes them
    const second = await plan(token, { scope: 'week' });
    const secondIds = second.proposals.map((p) => p.taskId);
    expect(secondIds).not.toContain(t1.id);
    expect(secondIds).not.toContain(t2.id);
  });

  it('skips placements for tasks that are no longer unscheduled', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const space = await seedSpace(t, s.adminId);
    const t1 = await seedTask(t, s.adminId, space.id, { estimateMin: 30 });
    const t2 = await seedTask(t, s.adminId, space.id, { estimateMin: 30 });
    await repo(t, s.adminId).tasks.update(t1.id, { status: 'scheduled', startAt: NOW + 60000, endAt: NOW + 3600000 });

    const res = await app.request('/api/v1/plan/accept', {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({
        placements: [
          { taskId: t1.id, startAt: NOW + 7200000, endAt: NOW + 9000000 },
          { taskId: t2.id, startAt: NOW + 7200000, endAt: NOW + 9000000 },
        ],
      }),
    });
    expect(res.status).toBe(200);
    const r = repo(t, s.adminId);
    const got1 = await r.tasks.find(t1.id);
    expect(got1?.status).toBe('scheduled');
    expect(got1?.startAt).toBe(NOW + 60000); // unchanged
    const got2 = await r.tasks.find(t2.id);
    expect(got2?.status).toBe('scheduled');
    expect(got2?.startAt).toBe(NOW + 7200000);
  });

  it('includes the current-period unplaced flexible occurrence', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const space = await seedSpace(t, s.adminId);
    const routine = await repo(t, s.adminId).routines.insert({
      spaceId: space.id,
      title: 'Flex gym',
      mode: 'flexible',
      schedule: [
        {
          effectiveFrom: '2026-12-01',
          mode: 'flexible',
          rule: {
            count: 1,
            period: 'week',
            durationMin: 30,
            windows: [{ weekdays: [1, 2, 3, 4, 5], start: '09:00', end: '11:00' }],
            minGapDays: 1,
            startsOn: '2026-12-01',
            ends: { type: 'never' },
          },
        },
      ],
    });
    const occ = await seedTask(t, s.adminId, space.id, {
      title: 'Gym',
      estimateMin: 30,
      routineId: routine.id,
      periodKey: 'W:2026-12-14',
      occurrenceSlot: 0,
    });

    const res = await plan(token, { scope: 'week' });
    expect(res.proposals.map((p) => p.taskId)).toContain(occ.id);
  });

  it('never proposes into a window rejected with "never here"', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const space = await seedSpace(t, s.adminId);
    const t1 = await seedTask(t, s.adminId, space.id, { title: 't1', estimateMin: 60 });

    const rejFrom = toInstant('2026-12-16', '15:12', 'UTC');
    const rejTo = toInstant('2026-12-16', '18:00', 'UTC');
    const rej = await app.request('/api/v1/suggest/reject', {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({ taskId: t1.id, startAt: rejFrom, endAt: rejTo }),
    });
    expect(rej.status).toBe(200);

    const res = await plan(token, { scope: 'day' });
    const proposal = res.proposals.find((p) => p.taskId === t1.id);
    expect(proposal).toBeDefined();
    expect(proposal?.startAt).toBeGreaterThanOrEqual(rejTo);
  });
});
