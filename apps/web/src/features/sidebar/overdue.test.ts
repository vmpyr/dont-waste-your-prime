// Overdue classification (missed / deadline-passed / routine) + the
// "auto-skips in …" countdown math (rounded down).
import { describe, expect, it } from 'vitest';
import type { TaskDTO } from '@prime/contracts';
import { autoSkipRemaining, classifyOverdue, groupOverdue } from './overdue.ts';

const base = {
  notesMd: '',
  templateValues: {},
  estimateMin: 30,
  startAt: null,
  endAt: null,
  deadlineAt: null,
  deadlineAllDay: false,
  priority: 3,
  status: 'unscheduled' as const,
  remindersMode: 'inherit' as const,
  reminders: [],
  routineId: null,
  occurrenceDate: null,
  periodKey: null,
  detached: false,
  completion: null,
  missed: false,
  missedAt: null,
  autoSkipAt: null,
  nightPlaced: false,
  hasNotes: false,
  timerRunning: false,
  version: 1,
  updatedAt: 1000,
};

function task(p: Partial<TaskDTO> & Pick<TaskDTO, 'id' | 'spaceId' | 'title'>): TaskDTO {
  return { ...base, ...p } as TaskDTO;
}

describe('classifyOverdue', () => {
  it('puts routine occurrences, deadline-passed and missed rows in their groups', () => {
    expect(classifyOverdue(task({ id: 'a', spaceId: 's', title: 'run', routineId: 'rt-1' }))).toBe('routine');
    expect(
      classifyOverdue(task({ id: 'b', spaceId: 's', title: 'form', status: 'unscheduled', deadlineAt: 100 })),
    ).toBe('deadline');
    expect(
      classifyOverdue(task({ id: 'c', spaceId: 's', title: 'bank', status: 'scheduled', endAt: 50 })),
    ).toBe('missed');
  });
});

describe('groupOverdue', () => {
  it('partitions rows and orders each group', () => {
    const missedEarly = task({ id: 'm1', spaceId: 's', title: 'a', status: 'scheduled', endAt: 100, missedAt: 100 });
    const missedLate = task({ id: 'm2', spaceId: 's', title: 'b', status: 'scheduled', endAt: 200, missedAt: 200 });
    const deadlineLate = task({ id: 'd1', spaceId: 's', title: 'c', status: 'unscheduled', deadlineAt: 300 });
    const deadlineEarly = task({ id: 'd2', spaceId: 's', title: 'd', status: 'unscheduled', deadlineAt: 150 });
    const routine = task({ id: 'r1', spaceId: 's', title: 'e', routineId: 'rt-1', occurrenceDate: '2026-12-16' });

    const g = groupOverdue([missedLate, deadlineLate, routine, deadlineEarly, missedEarly]);
    expect(g.missed.map((t) => t.id)).toEqual(['m1', 'm2']);
    expect(g.deadline.map((t) => t.id)).toEqual(['d2', 'd1']);
    expect(g.routine.map((t) => t.id)).toEqual(['r1']);
  });
});

describe('autoSkipRemaining', () => {
  it('rounds the countdown down to hours and minutes', () => {
    expect(autoSkipRemaining(1000 + 16 * 3600_000 + 300_000, 1000)).toEqual({ hours: 16, minutes: 5 });
    expect(autoSkipRemaining(1000 + 90 * 60_000, 1000)).toEqual({ hours: 1, minutes: 30 });
    expect(autoSkipRemaining(1000 + 45 * 60_000, 1000)).toEqual({ hours: 0, minutes: 45 });
    expect(autoSkipRemaining(1000 + 30_000, 1000)).toEqual({ hours: 0, minutes: 0 });
  });

  it('never reports a negative countdown', () => {
    expect(autoSkipRemaining(1000, 5000)).toEqual({ hours: 0, minutes: 0 });
  });
});
