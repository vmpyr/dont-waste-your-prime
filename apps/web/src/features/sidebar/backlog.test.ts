// Grouping/sorting of the unscheduled backlog: flexible-occurrence groups
// keyed to the current week, backlog sorting semantics, hidden-space filter.
import { describe, expect, it } from 'vitest';
import type { RoutineDTO, SpaceDTO, TaskDTO } from '@prime/contracts';
import {
  BACKLOG_SORTS,
  groupUnscheduled,
  isBacklogCandidate,
  sortBacklog,
  taskSpaceVisible,
  weekPeriodKey,
  weekStartOf,
} from './backlog.ts';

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

function space(p: Partial<SpaceDTO> & Pick<SpaceDTO, 'id' | 'kind' | 'name' | 'color' | 'icon'>): SpaceDTO {
  return {
    visible: true,
    archivedAt: null,
    sortOrder: 0,
    weeklyTargetMin: null,
    defaultReminders: [],
    icsToken: null,
    projects: [],
    createdAt: 0,
    updatedAt: 0,
    version: 1,
    ...p,
  } as SpaceDTO;
}

function routine(p: Partial<RoutineDTO> & Pick<RoutineDTO, 'id' | 'spaceId' | 'title' | 'mode' | 'schedule'>): RoutineDTO {
  return {
    projectId: null,
    estimateMin: 60,
    priority: 3,
    remindersMode: 'inherit' as const,
    reminders: [],
    noteTemplate: [],
    defaultNotesMd: '',
    archivedAt: null,
    createdAt: 0,
    updatedAt: 0,
    version: 1,
    ...p,
  } as RoutineDTO;
}

describe('week helpers', () => {
  it('computes Monday-relative week starts', () => {
    expect(weekStartOf('2026-12-16', 1)).toBe('2026-12-14');
    expect(weekStartOf('2026-12-20', 1)).toBe('2026-12-14');
    expect(weekStartOf('2026-12-21', 1)).toBe('2026-12-21');
    // Sunday start
    expect(weekStartOf('2026-12-16', 7)).toBe('2026-12-13');
  });

  it('builds the flexible period key', () => {
    expect(weekPeriodKey('2026-12-14')).toBe('W:2026-12-14');
  });
});

describe('groupUnscheduled', () => {
  const weekStart = '2026-12-14';
  const flexible = task({
    id: 't-f1',
    spaceId: 'sp-1',
    title: 'Physics revision',
    routineId: 'rt-1',
    periodKey: 'W:2026-12-14',
  });
  const plain = task({ id: 't-1', spaceId: 'sp-1', title: 'Backlog item' });
  const rev = routine({
    id: 'rt-1',
    spaceId: 'sp-1',
    title: 'Physics revision',
    mode: 'flexible',
    schedule: [
      {
        effectiveFrom: '2026-12-01',
        mode: 'flexible',
        rule: {
          count: 3,
          period: 'week',
          durationMin: 90,
          windows: [{ weekdays: [1, 2, 3], start: '09:00', end: '12:00' }],
          minGapDays: 1,
          startsOn: '2026-12-01',
          ends: { type: 'after', count: 40 },
        },
      },
    ],
  });

  it('groups flexible occurrences of the current period under their routine', () => {
    const { routines, backlog } = groupUnscheduled(
      [flexible, task({ ...flexible, id: 't-f2' }), plain],
      undefined,
      [rev],
      weekStart,
    );
    expect(routines).toHaveLength(1);
    expect(routines[0]).toMatchObject({ routineId: 'rt-1', remaining: 2, total: 3 });
    expect(backlog.map((t) => t.id)).toEqual(['t-1']);
  });

  it('keeps flexible occurrences from other periods out of the group and backlog', () => {
    const other = task({ ...flexible, id: 't-f3', periodKey: 'W:2026-12-07' });
    const { routines, backlog } = groupUnscheduled([flexible, other], undefined, [rev], weekStart);
    expect(routines).toHaveLength(1);
    expect(routines[0]?.remaining).toBe(1);
    expect(backlog).toEqual([]);
  });

  it('falls back to the task title and null total when the routine is unknown', () => {
    const { routines } = groupUnscheduled([flexible], undefined, [], weekStart);
    expect(routines[0]).toMatchObject({ title: 'Physics revision', remaining: 1, total: null });
  });
});

describe('sortBacklog', () => {
  const mk = (id: string, p: Partial<TaskDTO>): TaskDTO => task({ id, spaceId: 'sp-1', title: id, ...p });

  it('sorts by priority P1→P4 (default)', () => {
    const list = [
      mk('a', { priority: 3 }),
      mk('b', { priority: 1 }),
      mk('c', { priority: 2 }),
    ];
    expect(sortBacklog(list, 'priority', new Map()).map((t) => t.id)).toEqual(['b', 'c', 'a']);
  });

  it('sorts by deadline soonest first, none last', () => {
    const list = [
      mk('a', { deadlineAt: null }),
      mk('b', { deadlineAt: 3000 }),
      mk('c', { deadlineAt: 2000 }),
    ];
    expect(sortBacklog(list, 'deadline', new Map()).map((t) => t.id)).toEqual(['c', 'b', 'a']);
  });

  it('sorts by space sidebar order', () => {
    const list = [
      mk('a', { spaceId: 'sp-2' }),
      mk('b', { spaceId: 'sp-1' }),
      mk('c', { spaceId: 'sp-3' }),
    ];
    const order = new Map([
      ['sp-1', 0],
      ['sp-2', 1],
      ['sp-3', 2],
    ]);
    expect(sortBacklog(list, 'space', order).map((t) => t.id)).toEqual(['b', 'a', 'c']);
  });

  it('sorts by duration longest first and by created newest first', () => {
    const list = [mk('a', { estimateMin: 30 }), mk('b', { estimateMin: 120 })];
    expect(sortBacklog(list, 'duration', new Map()).map((t) => t.id)).toEqual(['b', 'a']);
    const created = [mk('a', { updatedAt: 100 }), mk('b', { updatedAt: 900 })];
    expect(sortBacklog(created, 'created', new Map()).map((t) => t.id)).toEqual(['b', 'a']);
  });

  it('keeps every sort mode in the exported list', () => {
    expect(BACKLOG_SORTS).toEqual(['priority', 'deadline', 'space', 'duration', 'created']);
  });
});

describe('taskSpaceVisible', () => {
  const sp = space({ id: 'sp-1', kind: 'goal', name: 'Exam', color: 'indigo', icon: 'target' });

  it('filters hidden and archived spaces client-side', () => {
    const t = task({ id: 't-1', spaceId: 'sp-1', title: 'x' });
    expect(taskSpaceVisible(t, [sp])).toBe(true);
    expect(taskSpaceVisible(t, [{ ...sp, visible: false }])).toBe(false);
    expect(taskSpaceVisible(t, [{ ...sp, archivedAt: 5 }])).toBe(false);
    expect(taskSpaceVisible(t, undefined)).toBe(true);
  });
});

describe('isBacklogCandidate', () => {
  it('excludes deadline-passed unscheduled tasks (they belong to Overdue)', () => {
    const now = 1000;
    expect(
      isBacklogCandidate(task({ id: 'a', spaceId: 's', title: 'open', deadlineAt: 2000 }), now, 30),
    ).toBe(true);
    expect(
      isBacklogCandidate(task({ id: 'b', spaceId: 's', title: 'late', deadlineAt: 500 }), now, 30),
    ).toBe(false);
    // Routine occurrences are never deadline-missed.
    expect(
      isBacklogCandidate(task({ id: 'c', spaceId: 's', title: 'routine', routineId: 'rt-1', deadlineAt: 500 }), now, 30),
    ).toBe(true);
  });
});
