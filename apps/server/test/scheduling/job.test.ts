import { afterEach, describe, expect, it } from 'vitest';
import { toInstant } from '@prime/core';
import { systemRepos } from '../../src/repos/index.ts';
import { runLearnBreaksJob } from '../../src/jobs/learn.ts';
import { createTestApp, setupInstance, type TestApp } from '../app.ts';
import { repo, seedLunchHistory, seedSpace } from './seed.ts';

let t: TestApp;

async function fresh(date: string, time: string): Promise<TestApp> {
  t = await createTestApp();
  t.clock.set(toInstant(date, time, 'UTC'));
  return t;
}

afterEach(async () => {
  await t?.close();
});

describe('learn.breaks job', () => {
  it('learns once per logical day after dayStart+5m and records the last run', async () => {
    await fresh('2026-12-16', '14:00');
    const s = await setupInstance(t.app);
    const space = await seedSpace(t, s.adminId);
    await seedLunchHistory(t, s.adminId, space.id);

    await runLearnBreaksJob(t.deps);

    const blocks = await repo(t, s.adminId).blocks.list();
    const lunch = blocks.find((b) => b.kind === 'learned' && b.source === 'history');
    expect(lunch?.name).toBe('Lunch?');
    expect(lunch?.start).toBe('12:30');
    expect(lunch?.end).toBe('13:15');

    const kv = systemRepos(t.db.db).instanceKv;
    expect(await kv.get(`learn_last:${s.adminId}`)).toBe('2026-12-16');

    // second run is a no-op (already run this logical day)
    await runLearnBreaksJob(t.deps);
    expect((await repo(t, s.adminId).blocks.list()).length).toBe(1);
  });

  it('skips users before dayStart+5m and does not record the run', async () => {
    await fresh('2026-12-16', '08:02');
    const s = await setupInstance(t.app);
    const space = await seedSpace(t, s.adminId);
    await seedLunchHistory(t, s.adminId, space.id);

    await runLearnBreaksJob(t.deps);

    expect(await repo(t, s.adminId).blocks.list()).toHaveLength(0);
    const kv = systemRepos(t.db.db).instanceKv;
    expect(await kv.get(`learn_last:${s.adminId}`)).toBeNull();
  });
});
