import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isUniqueViolation } from '../src/db/dialect.ts';
import { repos, systemRepos } from '../src/repos/index.ts';
import { createTestDb, type TestDb } from './harness.ts';

let t: TestDb;

beforeAll(async () => {
  t = await createTestDb();
});

afterAll(async () => {
  await t.close();
});

async function makeUser(email: string, name: string) {
  return systemRepos(t.db).users.insert({
    email,
    name,
    passwordHash: 'hash',
  });
}

describe('migrations', () => {
  it('applies cleanly and creates every table', async () => {
    const u = await makeUser(`migrate-${Date.now()}-${Math.random()}@example.com`, 'Migrate');
    expect(u.id).toBeTruthy();
    // instance_kv works (unscoped)
    await systemRepos(t.db).instanceKv.set('k', 'v');
    expect(await systemRepos(t.db).instanceKv.get('k')).toBe('v');
  });
});

describe('repo isolation', () => {
  it("user B can't see or touch user A's rows", async () => {
    const a = await makeUser(`a-${Math.random()}@example.com`, 'A');
    const b = await makeUser(`b-${Math.random()}@example.com`, 'B');
    const ra = repos({ db: t.db, userId: a.id });
    const rb = repos({ db: t.db, userId: b.id });

    const space = await ra.spaces.insert({
      kind: 'calendar',
      name: 'A Space',
      color: 'blue',
      icon: 'calendar',
    });
    const task = await ra.tasks.insert({ spaceId: space.id, title: 'A task', estimateMin: 30 });

    expect(await ra.spaces.find(space.id)).not.toBeNull();
    expect(await rb.spaces.find(space.id)).toBeNull();
    expect(await rb.tasks.find(task.id)).toBeNull();
    expect((await rb.spaces.list()).length).toBe(0);
  });
});

describe('boolean / JSON mappers', () => {
  it('round-trips booleans and JSON columns', async () => {
    const u = await makeUser(`map-${Math.random()}@example.com`, 'Map');
    const r = repos({ db: t.db, userId: u.id });
    const space = await r.spaces.insert({
      kind: 'goal',
      name: 'Goals',
      color: 'green',
      icon: 'flag',
      weeklyTargetMin: 600,
    });
    const task = await r.tasks.insert({
      spaceId: space.id,
      title: 'Write report',
      estimateMin: 45,
      deadlineAllDay: true,
      templateValues: { effort: 'high', tags: ['a', 'b'] },
      reminders: [{ id: 'r1', anchor: 'start', offsetMin: 10, channels: 'all', allowAtNight: false }],
    });
    const got = await r.tasks.find(task.id);
    expect(got).not.toBeNull();
    expect(got?.deadlineAllDay).toBe(true);
    expect(got?.templateValues).toEqual({ effort: 'high', tags: ['a', 'b'] });
    expect(got?.reminders).toHaveLength(1);
    expect(typeof got?.deadlineAllDay).toBe('boolean');
  });
});

describe('partial unique indexes', () => {
  it('allows only one running timer per user', async () => {
    const u = await makeUser(`timer-${Math.random()}@example.com`, 'Timer');
    const r = repos({ db: t.db, userId: u.id });
    const space = await r.spaces.insert({ kind: 'calendar', name: 'S', color: 'red', icon: 'i' });
    const task = await r.tasks.insert({ spaceId: space.id, title: 't', estimateMin: 10 });
    await r.timeEntries.insert({ taskId: task.id, startAt: 1000, source: 'timer' });
    let threw = false;
    try {
      await r.timeEntries.insert({ taskId: task.id, startAt: 2000, source: 'timer' });
    } catch (err) {
      threw = isUniqueViolation(err);
    }
    expect(threw).toBe(true);
  });

  it('dedupes routine occurrences via ON CONFLICT DO NOTHING', async () => {
    const u = await makeUser(`occ-${Math.random()}@example.com`, 'Occ');
    const r = repos({ db: t.db, userId: u.id });
    const space = await r.spaces.insert({ kind: 'calendar', name: 'S2', color: 'amber', icon: 'i' });
    const routine = await r.routines.insert({
      spaceId: space.id,
      title: 'Daily',
      mode: 'fixed',
      schedule: [],
    });
    const occ = {
      spaceId: space.id,
      title: 'Occurrence',
      estimateMin: 20,
      status: 'scheduled' as const,
      routineId: routine.id,
      occurrenceDate: '2026-12-17',
      occurrenceSlot: 0,
    };
    await r.tasks.insertOccurrence(occ);
    await r.tasks.insertOccurrence(occ);
    const rows = await r.tasks.listAllByRoutine(routine.id);
    expect(rows.filter((x) => x.occurrenceDate === '2026-12-17' && x.occurrenceSlot === 0)).toHaveLength(1);
  });

  it('enforces flexible occurrence uniqueness by period_key', async () => {
    const u = await makeUser(`flex-${Math.random()}@example.com`, 'Flex');
    const r = repos({ db: t.db, userId: u.id });
    const space = await r.spaces.insert({ kind: 'calendar', name: 'S3', color: 'teal', icon: 'i' });
    const routine = await r.routines.insert({
      spaceId: space.id,
      title: 'Flex',
      mode: 'flexible',
      schedule: [],
    });
    const base = {
      spaceId: space.id,
      title: 'Flex occ',
      estimateMin: 15,
      status: 'unscheduled' as const,
      routineId: routine.id,
      periodKey: 'W:2026-12-14',
    };
    await r.tasks.insertOccurrence({ ...base, occurrenceSlot: 0 });
    await r.tasks.insertOccurrence({ ...base, occurrenceSlot: 0 });
    const rows = await r.tasks.listAllByRoutine(routine.id);
    expect(rows.filter((x) => x.periodKey === 'W:2026-12-14' && x.occurrenceSlot === 0)).toHaveLength(1);
  });
});

describe('transactions', () => {
  it('repos accept a transaction executor', async () => {
    const u = await makeUser(`tx-${Math.random()}@example.com`, 'Tx');
    const space = await repos({ db: t.db, userId: u.id }).spaces.insert({
      kind: 'calendar',
      name: 'TxSpace',
      color: 'violet',
      icon: 'i',
    });
    await t.db.transaction().execute(async (trx) => {
      const r = repos({ db: trx, userId: u.id });
      const task = await r.tasks.insert({ spaceId: space.id, title: 'in tx', estimateMin: 5 });
      expect(task.id).toBeTruthy();
      throw new Error('rollback');
    }).catch(() => undefined);
    const outside = repos({ db: t.db, userId: u.id });
    const all = await outside.tasks.list();
    expect(all.find((x) => x.title === 'in tx')).toBeUndefined();
  });
});