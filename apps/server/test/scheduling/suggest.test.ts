import { afterEach, describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import { DEFAULT_SETTINGS, type Interval, type SuggestedSlot } from '@prime/contracts';
import { nightIntervals, toInstant } from '@prime/core';
import { systemRepos } from '../../src/repos/index.ts';
import { createTestApp, createPat, setupInstance, type TestApp } from '../app.ts';
import { authHeaders, NOW, WEEK_TO, seedBlock, seedBusyEvent, seedSpace, seedTask } from './seed.ts';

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

async function suggest(
  taskId: string,
  token: string,
  extra: Record<string, unknown> = {},
): Promise<{ slots: SuggestedSlot[]; reasonIfEmpty: string | null }> {
  const res = await app.request('/api/v1/suggest', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ taskId, ...extra }),
  });
  expect(res.status).toBe(200);
  return (await res.json()) as { slots: SuggestedSlot[]; reasonIfEmpty: string | null };
}

describe('POST /suggest', () => {
  it('returns ≤3 non-overlapping slots that avoid busy, explicit blocks and night', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const space = await seedSpace(t, s.adminId);
    const task = await seedTask(t, s.adminId, space.id, { estimateMin: 60, priority: 1 });
    const busyFrom = toInstant('2026-12-17', '09:00', 'UTC');
    const busyTo = toInstant('2026-12-17', '10:00', 'UTC');
    await seedBusyEvent(t, s.adminId, space.id, busyFrom, busyTo);
    await seedBlock(t, s.adminId); // Fri 10:00–11:00

    const { slots, reasonIfEmpty } = await suggest(task.id, token);
    expect(reasonIfEmpty).toBeNull();
    expect(slots.length).toBeGreaterThanOrEqual(1);
    expect(slots.length).toBeLessThanOrEqual(3);

    slots.forEach((slot, i) => {
      expect(slot.rank).toBe((i + 1) as 1 | 2 | 3);
      expect(slot.endAt - slot.startAt).toBe(60 * 60000);
      expect(slot.startAt).toBeGreaterThanOrEqual(NOW);
    });
    for (let i = 1; i < slots.length; i++) {
      const prev = slots[i - 1] as SuggestedSlot;
      const cur = slots[i] as SuggestedSlot;
      expect(cur.startAt).toBeGreaterThanOrEqual(prev.endAt);
    }

    const busyExpanded: Interval = { from: busyFrom - 10 * 60000, to: busyTo + 10 * 60000 };
    const blockIv: Interval = { from: toInstant('2026-12-18', '10:00', 'UTC'), to: toInstant('2026-12-18', '11:00', 'UTC') };
    for (const slot of slots) {
      const iv: Interval = { from: slot.startAt, to: slot.endAt };
      expect(iv.to <= busyExpanded.from || iv.from >= busyExpanded.to).toBe(true);
      expect(iv.to <= blockIv.from || iv.from >= blockIv.to).toBe(true);
      expect(nightIntervals(iv.from, iv.to, DEFAULT_SETTINGS.dayBoundaries, 'UTC')).toHaveLength(0);
    }
  });

  it('returns a reason when no slot fits (too_long)', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const space = await seedSpace(t, s.adminId);
    const task = await seedTask(t, s.adminId, space.id, { estimateMin: 120 });
    // one timed busy event covering the whole suggest range
    await seedBusyEvent(t, s.adminId, space.id, toInstant('2026-12-16', '08:00', 'UTC'), WEEK_TO);

    const { slots, reasonIfEmpty } = await suggest(task.id, token);
    expect(slots).toHaveLength(0);
    expect(reasonIfEmpty).toBe('too_long');
  });

  it('honors allowAfterDeadline (no_slot_before_deadline otherwise)', async () => {
    await fresh();
    const s = await setupInstance(app);
    const token = await createPat(t.db, s.adminId, 'rw');
    const space = await seedSpace(t, s.adminId);
    // deadline today 16:00 → no 60m slot before it from 15:15
    const task = await seedTask(t, s.adminId, space.id, {
      estimateMin: 60,
      deadlineAt: toInstant('2026-12-16', '16:00', 'UTC'),
    });

    const body1 = await suggest(task.id, token);
    expect(body1.slots).toHaveLength(0);
    expect(body1.reasonIfEmpty).toBe('no_slot_before_deadline');

    const body2 = await suggest(task.id, token, { allowAfterDeadline: true });
    expect(body2.slots.length).toBeGreaterThanOrEqual(1);
  });
});

describe('suggest isolation', () => {
  it('404s when the task belongs to another user', async () => {
    await fresh();
    const s = await setupInstance(app);
    const space = await seedSpace(t, s.adminId);
    const task = await seedTask(t, s.adminId, space.id);

    const bUser = await systemRepos(t.db.db).users.insert({
      email: `b-${Date.now()}@example.com`,
      name: 'B',
      passwordHash: 'x',
    });
    const otherToken = await createPat(t.db, bUser.id, 'rw');
    const res = await app.request('/api/v1/suggest', {
      method: 'POST',
      headers: authHeaders(otherToken),
      body: JSON.stringify({ taskId: task.id }),
    });
    expect(res.status).toBe(404);
  });
});
