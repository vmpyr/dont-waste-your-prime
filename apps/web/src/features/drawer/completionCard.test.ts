// Tests: completion card logic: planned/duration deviation labels
// and the editable reflection chip set (early / late / both on tie).
import { describe, expect, it } from 'vitest';
import { reflectionChipSet } from '@prime/core/domain';
import type { TaskDTO } from '@prime/contracts';
import { completionDeviationLabel, plannedMinutes } from './CompletionCard.tsx';
import { statusLine } from './TaskDrawer.tsx';

const baseTask = (p: Partial<TaskDTO> & Pick<TaskDTO, 'id'>): TaskDTO =>
  ({
    spaceId: 'sp-exam',
    projectId: null,
    title: 'Read organic chem notes',
    notesMd: '',
    templateValues: {},
    estimateMin: 60,
    startAt: 1_000_000,
    endAt: 1_000_000 + 3_600_000,
    deadlineAt: null,
    deadlineAllDay: false,
    priority: 3,
    status: 'done',
    remindersMode: 'inherit',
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
    updatedAt: 1_000_000,
    ...p,
  }) as TaskDTO;

const t = (key: string) => key;

describe('completion card logic', () => {
  it('planned minutes = scheduled span when scheduled', () => {
    expect(plannedMinutes(baseTask({ id: 'a' }))).toBe(60);
  });

  it('planned minutes = estimate when unscheduled', () => {
    const task = baseTask({ id: 'b', startAt: null, endAt: null, estimateMin: 45 });
    expect(plannedMinutes(task)).toBe(45);
  });

  it('renders deviation when actual differs from planned', () => {
    const done = baseTask({
      id: 'c',
      completion: {
        startedAt: 1_000_000,
        finishedAt: 1_000_000 + 4_500_000,
        durationMin: 75,
        reflectionKind: 'late',
        reflectionReason: 'underestimated',
        reflectionText: '',
        autoSkipped: false,
        logged: true,
      },
    });
    // 75m vs 60m planned → +25%
    expect(completionDeviationLabel(done)).toContain('+25%');
    expect(statusLine(done, 'UTC', t)).toContain('1h 15m (+25%)');
  });

  it('no deviation when actual equals planned', () => {
    const onTime = baseTask({
      id: 'd',
      completion: {
        startedAt: 1_000_000,
        finishedAt: 1_000_000 + 3_600_000,
        durationMin: 60,
        reflectionKind: null,
        reflectionReason: null,
        reflectionText: '',
        autoSkipped: false,
        logged: true,
      },
    });
    expect(completionDeviationLabel(onTime)).toBe('');
  });
});

describe('reflection chip set (editable any time)', () => {
  it('early set when duration < planned', () => {
    const set = reflectionChipSet(45, 60);
    expect(set.kind).toBe('early');
    expect(set.reasons).toEqual(['productive', 'overestimated', 'cut_short']);
  });

  it('late set when duration > planned', () => {
    const set = reflectionChipSet(75, 60);
    expect(set.kind).toBe('late');
    expect(set.reasons).toEqual(['underestimated', 'distracted', 'scope_grew']);
  });

  it('both sets when duration equals planned', () => {
    const set = reflectionChipSet(60, 60);
    expect(set.kind).toBe('both');
    expect(set.reasons).toHaveLength(6);
  });
});
