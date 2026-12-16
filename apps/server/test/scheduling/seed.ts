import type { Interval } from '@prime/contracts';
import { toInstant } from '@prime/core';
import { repos } from '../../src/repos/index.ts';
import type { BlockInsert } from '../../src/repos/blocks.ts';
import type { SpaceInsert } from '../../src/repos/spaces.ts';
import type { TaskInsert } from '../../src/repos/tasks.ts';
import type { TestApp } from '../app.ts';

// Default settings: tz UTC, boundaries 08:00→00:00, granularity 15, buffer 10.
// "Today" = Wed 2026-12-16 15:12 UTC (matches the sample day).
export const NOW = toInstant('2026-12-16', '15:12', 'UTC');
export const WEEK_TO = toInstant('2026-12-23', '00:00', 'UTC');
export const RANGE: Interval = { from: NOW, to: WEEK_TO };

export function repo(t: TestApp, userId: string) {
  return repos({ db: t.db.db, userId });
}

export async function seedSpace(t: TestApp, userId: string, over: Partial<SpaceInsert> = {}): Promise<{ id: string }> {
  return repo(t, userId).spaces.insert({ kind: 'calendar', name: 'Space', color: 'blue', icon: 'calendar', ...over });
}

export async function seedTask(
  t: TestApp,
  userId: string,
  spaceId: string,
  over: Partial<TaskInsert> = {},
): Promise<{ id: string; status: string }> {
  return repo(t, userId).tasks.insert({ spaceId, title: 'Task', estimateMin: 60, ...over });
}

export async function seedBusyEvent(
  t: TestApp,
  userId: string,
  spaceId: string,
  from: number,
  to: number,
): Promise<{ id: string }> {
  return repo(t, userId).events.insert({
    spaceId,
    title: 'Busy',
    allDay: false,
    floating: false,
    busy: true,
    tz: 'UTC',
    startAt: from,
    endAt: to,
  });
}

export async function seedBlock(t: TestApp, userId: string, over: Partial<BlockInsert> = {}): Promise<{ id: string }> {
  return repo(t, userId).blocks.insert({
    kind: 'explicit',
    name: 'Focus',
    weekdays: [5],
    start: '10:00',
    end: '11:00',
    source: 'manual',
    ...over,
  });
}

/** A done task filling [fromTime, toTime) on `date` — feeds learning + productivity. */
export async function seedDone(
  t: TestApp,
  userId: string,
  spaceId: string,
  date: string,
  fromTime: string,
  toTime: string,
): Promise<void> {
  const from = toInstant(date, fromTime, 'UTC');
  const to = toInstant(date, toTime, 'UTC');
  await repo(t, userId).tasks.insert({
    spaceId,
    title: 'Work',
    estimateMin: 60,
    status: 'done',
    actualStartAt: from,
    finishedAt: to,
    actualDurationMin: Math.round((to - from) / 60000),
  });
}

/** The 3-Wednesday lunch pattern from the core learn tests (11:00–12:30 + 13:15–14:00). */
export async function seedLunchHistory(t: TestApp, userId: string, spaceId: string): Promise<void> {
  for (const date of ['2026-11-25', '2026-12-02', '2026-12-09']) {
    await seedDone(t, userId, spaceId, date, '11:00', '12:30');
    await seedDone(t, userId, spaceId, date, '13:15', '14:00');
  }
}

export function authHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}
