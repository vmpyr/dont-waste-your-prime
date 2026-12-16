import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { DEFAULT_SETTINGS, type SchedulingContext } from '@prime/contracts';
import { nightIntervals, toInstant } from '@prime/core';
import { createTestApp, createPat, setupInstance, type TestApp } from '../app.ts';
import { authHeaders, NOW, RANGE, seedBlock, seedBusyEvent, seedSpace, seedTask } from './seed.ts';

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

async function context(token: string, from: number, to: number): Promise<SchedulingContext> {
  const res = await app.request(`/api/v1/scheduling/context?from=${from}&to=${to}`, {
    headers: authHeaders(token),
  });
  expect(res.status).toBe(200);
  return (await res.json()) as SchedulingContext;
}

describe('GET /scheduling/context', () => {
  it('returns busy, hard blocks, soft blocks, 7×96 productivity, rejections and settings', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const space = await seedSpace(t, s.adminId);
    const task = await seedTask(t, s.adminId, space.id);
    const busyFrom = toInstant('2026-12-17', '09:00', 'UTC');
    const busyTo = toInstant('2026-12-17', '10:00', 'UTC');
    await seedBusyEvent(t, s.adminId, space.id, busyFrom, busyTo);
    await seedBlock(t, s.adminId); // explicit Fri 10:00–11:00

    // learned break via a rejection (inside the requested range)
    const rejectRes = await app.request('/api/v1/suggest/reject', {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({
        taskId: task.id,
        startAt: toInstant('2026-12-16', '17:00', 'UTC'),
        endAt: toInstant('2026-12-16', '17:30', 'UTC'),
      }),
    });
    expect(rejectRes.status).toBe(200);

    const ctx = await context(token, RANGE.from, RANGE.to);
    expect(ctx.from).toBe(RANGE.from);
    expect(ctx.to).toBe(RANGE.to);

    // busy includes the seeded event
    const busyIv = ctx.busy.find((iv) => iv.from === busyFrom && iv.to === busyTo);
    expect(busyIv).toBeDefined();

    // hard blocks include the explicit block's Fri occurrence
    const hardIv = ctx.hardBlocks.find((iv) => iv.from === toInstant('2026-12-18', '10:00', 'UTC') && iv.to === toInstant('2026-12-18', '11:00', 'UTC'));
    expect(hardIv).toBeDefined();

    // soft blocks include the learned rejection block (Wed 17:00–17:30)
    const soft = ctx.softBlocks.find((b) => b.interval.from === toInstant('2026-12-16', '17:00', 'UTC'));
    expect(soft).toBeDefined();
    expect(soft?.confidence).toBe(0.6);

    // rejections surfaced
    expect(ctx.rejections.some((iv) => iv.from === toInstant('2026-12-16', '17:00', 'UTC'))).toBe(true);

    // productivity matrix + settings subset
    expect(ctx.productivity).toHaveLength(672);
    for (const v of ctx.productivity) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(ctx.settings.timezone).toBe('UTC');
    expect(ctx.settings.bufferMin).toBe(10);
    expect(ctx.settings.hiddenAsBusy).toBe(true);
    expect(ctx.settings.dayBoundaries.default.start).toBe('08:00');
  });

  it('is empty for a fresh user (except night hard blocks)', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const ctx = await context(token, RANGE.from, RANGE.to);
    expect(ctx.busy).toHaveLength(0);
    expect(ctx.softBlocks).toHaveLength(0);
    expect(ctx.rejections).toHaveLength(0);
    // hardBlocks = night intervals only
    const nights = nightIntervals(RANGE.from, RANGE.to, DEFAULT_SETTINGS.dayBoundaries, 'UTC');
    expect(ctx.hardBlocks).toHaveLength(nights.length);
    for (const iv of ctx.hardBlocks) {
      expect(nightIntervals(iv.from, iv.to, DEFAULT_SETTINGS.dayBoundaries, 'UTC')).toHaveLength(1);
    }
  });
});
