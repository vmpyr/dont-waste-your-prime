import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { newId, type BlockDTO } from '@prime/contracts';
import { toInstant } from '@prime/core';
import { createTestApp, createPat, setupInstance, type TestApp } from '../app.ts';
import { authHeaders, NOW, repo, seedLunchHistory, seedSpace, seedTask } from './seed.ts';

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

async function listBlocks(token: string): Promise<BlockDTO[]> {
  const res = await app.request('/api/v1/blocks', { headers: authHeaders(token) });
  expect(res.status).toBe(200);
  return (await res.json()) as BlockDTO[];
}

async function createBlock(token: string, over: Record<string, unknown> = {}): Promise<BlockDTO> {
  const res = await app.request('/api/v1/blocks', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({
      id: newId(),
      kind: 'explicit',
      name: 'Focus',
      weekdays: [1, 2, 3, 4, 5],
      start: '09:00',
      end: '10:00',
      ...over,
    }),
  });
  expect(res.status).toBe(200);
  return (await res.json()) as BlockDTO;
}

async function reject(token: string, taskId: string | null, startAt: number, endAt: number): Promise<void> {
  const res = await app.request('/api/v1/suggest/reject', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ ...(taskId != null ? { taskId } : {}), startAt, endAt }),
  });
  expect(res.status).toBe(200);
}

describe('blocks CRUD', () => {
  it('creates an explicit block with the client id, patches it, and deletes it', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const created = await createBlock(token);
    expect(created.kind).toBe('explicit');
    expect(created.source).toBe('manual');
    expect(created.suppressed).toBe(false);
    expect(created.confidence).toBeNull();
    expect(created.version).toBe(1);

    const listed = await listBlocks(token);
    expect(listed.map((b) => b.id)).toContain(created.id);

    const patched = await app.request(`/api/v1/blocks/${created.id}`, {
      method: 'PATCH',
      headers: authHeaders(token),
      body: JSON.stringify({ name: 'Deep work', start: '08:30' }),
    });
    expect(patched.status).toBe(200);
    const patchedBody = (await patched.json()) as BlockDTO;
    expect(patchedBody.name).toBe('Deep work');
    expect(patchedBody.start).toBe('08:30');
    expect(patchedBody.version).toBe(2);

    const del = await app.request(`/api/v1/blocks/${created.id}`, { method: 'DELETE', headers: authHeaders(token) });
    expect(del.status).toBe(200);
    const after = await listBlocks(token);
    expect(after.map((b) => b.id)).not.toContain(created.id);
  });

  it('404s on patch/delete of an unknown block', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const res = await app.request(`/api/v1/blocks/${newId()}`, { method: 'PATCH', headers: authHeaders(token), body: JSON.stringify({ name: 'x' }) });
    expect(res.status).toBe(404);
    const del = await app.request(`/api/v1/blocks/${newId()}`, { method: 'DELETE', headers: authHeaders(token) });
    expect(del.status).toBe(404);
  });
});

describe('rejections', () => {
  it('creates a rejection-sourced learned block, then strengthens it', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const space = await seedSpace(t, s.adminId);
    const task = await seedTask(t, s.adminId, space.id);

    await reject(token, task.id, toInstant('2026-12-16', '09:08', 'UTC'), toInstant('2026-12-16', '09:43', 'UTC'));
    const afterFirst = await listBlocks(token);
    const learned = afterFirst.find((b) => b.kind === 'learned');
    expect(learned).toBeDefined();
    expect(learned?.source).toBe('rejection');
    expect(learned?.name).toBe('Break?');
    expect(learned?.weekdays).toEqual([3]); // Wed
    expect(learned?.start).toBe('09:15'); // rounded to 15m
    expect(learned?.end).toBe('09:45');
    expect(learned?.confidence).toBe(0.6);

    // overlapping rejection strengthens it
    await reject(token, task.id, toInstant('2026-12-16', '09:15', 'UTC'), toInstant('2026-12-16', '09:45', 'UTC'));
    const afterSecond = await listBlocks(token);
    const strengthened = afterSecond.find((b) => b.kind === 'learned');
    expect(strengthened?.id).toBe(learned?.id);
    expect(strengthened?.confidence).toBe(0.75);

    // rejection rows persisted (context input)
    const rows = await repo(t, s.adminId).suggestionRejections.list();
    expect(rows).toHaveLength(2);
  });
});

describe('learned blocks', () => {
  it('recompute learns a lunch break from synthetic history', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const space = await seedSpace(t, s.adminId);
    await seedLunchHistory(t, s.adminId, space.id);

    const res = await app.request('/api/v1/blocks/learned/recompute', {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);

    const blocks = await listBlocks(token);
    const lunch = blocks.find((b) => b.kind === 'learned' && b.source === 'history');
    expect(lunch).toBeDefined();
    expect(lunch?.name).toBe('Lunch?');
    expect(lunch?.weekdays).toEqual([3]);
    expect(lunch?.start).toBe('12:30');
    expect(lunch?.end).toBe('13:15');
    expect(lunch?.confidence).toBe(0.75);
  });

  it('delete of a learned block suppresses it and recompute does not recreate it', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const space = await seedSpace(t, s.adminId);
    await seedLunchHistory(t, s.adminId, space.id);

    await app.request('/api/v1/blocks/learned/recompute', { method: 'POST', headers: authHeaders(token), body: JSON.stringify({}) });
    const lunch = (await listBlocks(token)).find((b) => b.kind === 'learned' && b.source === 'history');
    expect(lunch).toBeDefined();

    const del = await app.request(`/api/v1/blocks/${lunch?.id}`, { method: 'DELETE', headers: authHeaders(token) });
    expect(del.status).toBe(200);
    const afterDelete = await listBlocks(token);
    const suppressed = afterDelete.find((b) => b.id === lunch?.id);
    expect(suppressed?.suppressed).toBe(true);

    await app.request('/api/v1/blocks/learned/recompute', { method: 'POST', headers: authHeaders(token), body: JSON.stringify({}) });
    const afterRecompute = await listBlocks(token);
    const learned = afterRecompute.filter((b) => b.kind === 'learned');
    expect(learned).toHaveLength(1);
    expect(learned[0]?.id).toBe(lunch?.id);
    expect(learned[0]?.suppressed).toBe(true);
  });

  it('confirm turns a learned block explicit (confidence cleared)', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const space = await seedSpace(t, s.adminId);
    const task = await seedTask(t, s.adminId, space.id);
    await reject(token, task.id, toInstant('2026-12-16', '09:08', 'UTC'), toInstant('2026-12-16', '09:43', 'UTC'));
    const learned = (await listBlocks(token)).find((b) => b.kind === 'learned');
    expect(learned).toBeDefined();

    const res = await app.request(`/api/v1/blocks/${learned?.id}/confirm`, {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const confirmed = (await res.json()) as BlockDTO;
    expect(confirmed.kind).toBe('explicit');
    expect(confirmed.confidence).toBeNull();
    expect(confirmed.id).toBe(learned?.id);
  });

  it('reset deletes every learned block (incl. suppressed) but keeps explicit ones', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const space = await seedSpace(t, s.adminId);
    const task = await seedTask(t, s.adminId, space.id);
    await reject(token, task.id, toInstant('2026-12-16', '09:08', 'UTC'), toInstant('2026-12-16', '09:43', 'UTC'));
    await createBlock(token);

    const res = await app.request('/api/v1/blocks/learned/reset', {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const blocks = await listBlocks(token);
    expect(blocks.filter((b) => b.kind === 'learned')).toHaveLength(0);
    expect(blocks.filter((b) => b.kind === 'explicit')).toHaveLength(1);
  });
});
