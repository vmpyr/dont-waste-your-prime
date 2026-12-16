import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { newId } from '@prime/contracts';
import { systemRepos } from '../../src/repos/index.ts';
import { createTestApp, createPat, setupInstance, type TestApp } from '../app.ts';
import { authHeaders, NOW, RANGE, seedBlock, seedSpace, seedTask } from './seed.ts';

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

async function otherUserToken(): Promise<string> {
  const b = await systemRepos(t.db.db).users.insert({
    email: `b-${Date.now()}-${Math.random()}@example.com`,
    name: 'B',
    passwordHash: 'x',
  });
  return createPat(t.db, b.id, 'rw');
}

describe('scheduling isolation', () => {
  it("user B cannot see or touch user A's blocks and tasks", async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const space = await seedSpace(t, s.adminId);
    const task = await seedTask(t, s.adminId, space.id);
    const block = await seedBlock(t, s.adminId);
    const bToken = await otherUserToken();

    // B sees no blocks
    const blocksRes = await app.request('/api/v1/blocks', { headers: authHeaders(bToken) });
    expect(blocksRes.status).toBe(200);
    expect((await blocksRes.json()) as unknown[]).toHaveLength(0);

    // B's context is empty
    const ctxRes = await app.request(`/api/v1/scheduling/context?from=${RANGE.from}&to=${RANGE.to}`, {
      headers: authHeaders(bToken),
    });
    expect(ctxRes.status).toBe(200);
    const ctx = (await ctxRes.json()) as { busy: unknown[]; softBlocks: unknown[]; rejections: unknown[] };
    expect(ctx.busy).toHaveLength(0);
    expect(ctx.softBlocks).toHaveLength(0);
    expect(ctx.rejections).toHaveLength(0);

    // B gets 404 on A's task
    const sugRes = await app.request('/api/v1/suggest', {
      method: 'POST',
      headers: authHeaders(bToken),
      body: JSON.stringify({ taskId: task.id }),
    });
    expect(sugRes.status).toBe(404);

    // B gets 404 patching/deleting A's block
    const patchRes = await app.request(`/api/v1/blocks/${block.id}`, {
      method: 'PATCH',
      headers: authHeaders(bToken),
      body: JSON.stringify({ name: 'hijack' }),
    });
    expect(patchRes.status).toBe(404);
    const delRes = await app.request(`/api/v1/blocks/${block.id}`, { method: 'DELETE', headers: authHeaders(bToken) });
    expect(delRes.status).toBe(404);

    // A's block is untouched
    const after = (await (await app.request('/api/v1/blocks', { headers: authHeaders(token) })).json()) as { id: string }[];
    expect(after.map((b) => b.id)).toContain(block.id);
  });

  it('rejects for an unknown block id with 404', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const res = await app.request(`/api/v1/blocks/${newId()}/confirm`, {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(404);
  });
});
