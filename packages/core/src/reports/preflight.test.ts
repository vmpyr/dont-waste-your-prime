import { describe, expect, it } from 'vitest';
import type { TaskStatus } from '@prime/contracts';
import { preflightItems } from './preflight.ts';
import type { CountedTaskLike } from './compute.ts';
import { toInstant } from '../time/helpers.ts';

const TZ = 'Europe/Berlin';
const at = (d: string, t: string): number => toInstant(d, t, TZ);
const from = at('2026-12-07', '08:00');
const to = at('2026-12-14', '08:00');
const SP = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const RT = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

let seq = 0;
const uuid = (): string => {
  seq += 1;
  return `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`;
};

function task(partial: Partial<CountedTaskLike> & { id: string; title: string; status: TaskStatus }): CountedTaskLike {
  return {
    spaceId: SP,
    projectId: null,
    startAt: null,
    endAt: null,
    deadlineAt: null,
    estimateMin: 60,
    routineId: null,
    reflectionReason: null,
    finishedAt: null,
    actualDurationMin: null,
    missedAt: null,
    templateValues: {},
    ...partial,
  };
}

const input = { from, to, now: to, partial: false };

describe('preflightItems', () => {
  it('returns only tasks still needing a status', () => {
    const tasks: CountedTaskLike[] = [
      task({ id: uuid(), title: 'Done', status: 'done', startAt: at('2026-12-07', '10:00'), endAt: at('2026-12-07', '11:00') }),
      task({ id: uuid(), title: 'Skipped', status: 'skipped', startAt: at('2026-12-07', '11:00'), endAt: at('2026-12-07', '11:30'), reflectionReason: 'deprioritized' }),
      task({ id: uuid(), title: 'Scheduled', status: 'scheduled', startAt: at('2026-12-07', '13:00'), endAt: at('2026-12-07', '14:00') }),
      task({ id: uuid(), title: 'In progress', status: 'in_progress', startAt: at('2026-12-08', '09:00'), endAt: at('2026-12-08', '10:00') }),
      task({ id: uuid(), title: 'Unplaced due', status: 'unscheduled', estimateMin: 30, deadlineAt: at('2026-12-09', '23:59') }),
      task({ id: uuid(), title: 'Flex leftover', status: 'scheduled', estimateMin: 90, routineId: RT, periodEndAt: at('2026-12-10', '08:00') }),
    ];
    const items = preflightItems(input, tasks);
    expect(items.map((i) => i.title)).toEqual(['Scheduled', 'In progress', 'Unplaced due', 'Flex leftover']);
    expect(items.every((i) => i.status !== 'done' && i.status !== 'skipped')).toBe(true);
  });

  it('excludes not_needed skips', () => {
    const tasks: CountedTaskLike[] = [
      task({ id: uuid(), title: 'Not needed', status: 'skipped', startAt: at('2026-12-07', '10:00'), endAt: at('2026-12-07', '10:30'), reflectionReason: 'not_needed' }),
      task({ id: uuid(), title: 'Needs status', status: 'unscheduled', estimateMin: 30, deadlineAt: at('2026-12-09', '23:59') }),
    ];
    expect(preflightItems(input, tasks).map((i) => i.title)).toEqual(['Needs status']);
  });
});