import { describe, expect, it } from 'vitest';
// Runtime-import the zod schema only in the test file to validate the computed snapshot (core src is types-only).
// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { WeeklyReportDataSchema } from '@prime/contracts';
import type { TaskStatus, WeeklyReportData } from '@prime/contracts';
import { computeWeeklyReport, type ComputeWeeklyReportInput, type CountedTaskLike } from './compute.ts';
import { toInstant } from '../time/helpers.ts';

const TZ = 'Europe/Berlin';
const DAY = { start: '08:00', end: '00:00' } as const;
const boundaries = {
  perWeekday: false,
  default: DAY,
  days: { 1: DAY, 2: DAY, 3: DAY, 4: DAY, 5: DAY, 6: DAY, 7: DAY },
};
const at = (d: string, t: string): number => toInstant(d, t, TZ);

const from = at('2026-12-07', '08:00');
const to = at('2026-12-14', '08:00');

const SP_EXAM = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SP_FIT = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SP_PERS = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const PR_MATH = '11111111-1111-4111-8111-111111111111';
const PR_PHYS = '22222222-2222-4222-8222-222222222222';
const PR_CHEM = '33333333-3333-4333-8333-333333333333';
const RT_MATH = '44444444-4444-4444-8444-444444444444';
const RT_PHYS = '55555555-5555-4555-8555-555555555555';

let seq = 0;
const uuid = (): string => {
  seq += 1;
  return `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`;
};

function task(partial: Partial<CountedTaskLike> & { id: string; title: string; spaceId: string; status: TaskStatus }): CountedTaskLike {
  return {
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

function baseInput(): ComputeWeeklyReportInput {
  return {
    from,
    to,
    now: at('2026-12-15', '15:12'),
    partial: false,
    weekStartDate: '2026-12-07',
    tz: TZ,
    settings: { dayBoundaries: boundaries },
    spaces: [
      { id: SP_EXAM, name: 'Competitive Exam', color: 'indigo', kind: 'goal', weeklyTargetMin: 1200 },
      { id: SP_FIT, name: 'Fitness', color: 'green', kind: 'goal', weeklyTargetMin: 240 },
      { id: SP_PERS, name: 'Personal', color: 'blue', kind: 'calendar', weeklyTargetMin: null },
    ],
    projects: [
      { id: PR_MATH, spaceId: SP_EXAM, name: 'Math', color: 'orange', weeklyTargetMin: null },
      { id: PR_PHYS, spaceId: SP_EXAM, name: 'Physics', color: 'teal', weeklyTargetMin: null },
      { id: PR_CHEM, spaceId: SP_EXAM, name: 'Chemistry', color: 'pink', weeklyTargetMin: null },
    ],
    tasks: [],
    routines: [],
    timeEntries: [],
    activity: [],
    previous: null,
  };
}

describe('computeWeeklyReport golden snapshot', () => {
  it('Dec 7–13 2026 sample week', () => {
    const input = baseInput();
    input.tasks = [
      task({ id: uuid(), title: 'Read organic chem notes', spaceId: SP_EXAM, projectId: PR_CHEM, status: 'done', startAt: at('2026-12-07', '10:00'), endAt: at('2026-12-07', '11:00'), finishedAt: at('2026-12-07', '11:20'), actualDurationMin: 75, reflectionReason: 'underestimated' }),
      task({ id: uuid(), title: 'Math practice Mon', spaceId: SP_EXAM, projectId: PR_MATH, status: 'done', startAt: at('2026-12-07', '14:00'), endAt: at('2026-12-07', '15:00'), finishedAt: at('2026-12-07', '15:00'), actualDurationMin: 60, routineId: RT_MATH, templateValues: { ch: '4.2', pb: 12, df: 4 } }),
      task({ id: uuid(), title: 'Math practice Tue', spaceId: SP_EXAM, projectId: PR_MATH, status: 'done', startAt: at('2026-12-08', '14:00'), endAt: at('2026-12-08', '15:00'), finishedAt: at('2026-12-08', '15:00'), actualDurationMin: 45, routineId: RT_MATH, templateValues: { ch: '4.2', pb: 15, df: 3 } }),
      task({ id: uuid(), title: 'Physics quick', spaceId: SP_EXAM, projectId: PR_PHYS, status: 'done', startAt: at('2026-12-08', '09:00'), endAt: at('2026-12-08', '10:00'), finishedAt: at('2026-12-08', '10:00'), actualDurationMin: 25 }),
      task({ id: uuid(), title: 'Chemistry drill', spaceId: SP_EXAM, projectId: PR_CHEM, status: 'done', startAt: at('2026-12-09', '11:00'), endAt: at('2026-12-09', '12:00'), finishedAt: at('2026-12-09', '12:00'), actualDurationMin: 130 }),
      task({ id: uuid(), title: 'Gym legs', spaceId: SP_FIT, status: 'done', startAt: at('2026-12-10', '18:00'), endAt: at('2026-12-10', '19:00'), finishedAt: at('2026-12-10', '19:00'), actualDurationMin: 60 }),
      task({ id: uuid(), title: 'Grocery run', spaceId: SP_PERS, status: 'done', startAt: at('2026-12-11', '18:30'), endAt: at('2026-12-11', '19:15'), finishedAt: at('2026-12-11', '19:15'), actualDurationMin: 50 }),
      task({ id: uuid(), title: 'Mock test', spaceId: SP_EXAM, status: 'done', startAt: at('2026-12-12', '09:00'), endAt: at('2026-12-12', '12:00'), finishedAt: at('2026-12-12', '12:00'), actualDurationMin: 180 }),
      task({ id: uuid(), title: 'Email professor', spaceId: SP_EXAM, status: 'skipped', startAt: at('2026-12-07', '11:00'), endAt: at('2026-12-07', '11:30'), reflectionReason: 'deprioritized' }),
      task({ id: uuid(), title: 'Cancel subscription', spaceId: SP_PERS, status: 'skipped', startAt: at('2026-12-09', '09:00'), endAt: at('2026-12-09', '09:30'), reflectionReason: 'not_needed' }),
      task({ id: uuid(), title: 'Call bank', spaceId: SP_PERS, status: 'scheduled', startAt: at('2026-12-09', '11:00'), endAt: at('2026-12-09', '11:30'), missedAt: at('2026-12-09', '12:00') }),
      task({ id: uuid(), title: 'Physics revision', spaceId: SP_EXAM, projectId: PR_PHYS, status: 'unscheduled', estimateMin: 90, routineId: RT_PHYS, periodEndAt: at('2026-12-09', '08:00') }),
      task({ id: uuid(), title: 'Submit scholarship', spaceId: SP_EXAM, status: 'unscheduled', estimateMin: 30, deadlineAt: at('2026-12-08', '23:59') }),
    ];
    input.routines = [
      {
        id: RT_MATH,
        title: 'Math practice',
        mode: 'fixed',
        noteTemplate: [
          { id: 'ch', label: 'Chapter', type: 'text' },
          { id: 'pb', label: 'Problems solved', type: 'number' },
          { id: 'df', label: 'Difficulty', type: 'rating' },
        ],
        occurrences: [
          ...['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-30'].map((d) => ({ status: 'done' as const, at: at(d, '14:00') })),
          { status: 'done', at: at('2026-12-07', '14:00') },
          { status: 'done', at: at('2026-12-08', '14:00') },
          { status: 'scheduled', at: at('2026-12-09', '16:00') },
          { status: 'done', at: at('2026-12-09', '22:00') },
        ],
      },
      {
        id: RT_PHYS,
        title: 'Physics revision',
        mode: 'flexible',
        noteTemplate: [{ id: 'tp', label: 'Topic', type: 'text' }],
        occurrences: [
          ...['2026-11-25', '2026-11-27', '2026-11-30'].map((d) => ({ status: 'done' as const, at: at(d, '09:00') })),
          { status: 'done', at: at('2026-12-07', '09:00') },
          { status: 'scheduled', at: at('2026-12-09', '09:00') },
          { status: 'scheduled', at: at('2026-12-11', '09:00') },
        ],
      },
    ];
    input.activity = [{ at: at('2026-12-08', '12:00') }, { at: at('2026-12-10', '15:00') }, { at: at('2026-12-20', '09:00') }];
    input.previous = {
      headline: { completionTime: 0.6, completionCount: 0.55, plannedMin: 700, actualMin: 500, deltaPts: null, counts: { done: 6, skipped: 1, notNeeded: 0, missed: 3 } },
      bySpace: [],
      estimation: { buckets: [], topUnder: [], topOver: [] },
      reflections: { early: {}, late: {}, skipped: {} },
      routines: [
        { routineId: RT_MATH, title: 'Math practice', adherence: 1, currentStreak: 6, bestStreak: 10 },
        { routineId: RT_PHYS, title: 'Physics revision', adherence: 1, currentStreak: 3, bestStreak: 5 },
      ],
      templates: [],
      heatmap: [],
      missedList: [],
      rescheduledCount: 0,
      insights: [],
    } as WeeklyReportData;

    const report = computeWeeklyReport(input);

    // Validate against the contracts schema (runtime import in test only).
    const parsed = WeeklyReportDataSchema.parse(report);

    // Key headline numbers.
    expect(parsed.headline.completionTime).toBe(0.76);
    expect(parsed.headline.completionCount).toBe(0.67);
    expect(parsed.headline.plannedMin).toBe(765);
    expect(parsed.headline.actualMin).toBe(625);
    expect(parsed.headline.deltaPts).toBe(0.16);
    expect(parsed.headline.counts).toEqual({ done: 8, skipped: 1, notNeeded: 1, missed: 3 });

    // Estimation buckets.
    const buckets = Object.fromEntries(parsed.estimation.buckets.map((b) => [b.label, b.count]));
    expect(buckets).toEqual({ '<0.5': 1, '0.5-0.8': 1, '0.8-1.2': 4, '1.2-1.5': 1, '>1.5': 1 });
    expect(parsed.estimation.topUnder.map((i) => i.title)).toEqual(['Chemistry drill', 'Read organic chem notes']);
    expect(parsed.estimation.topOver.map((i) => i.title)).toEqual(['Physics quick', 'Math practice Tue']);

    // bySpace.
    const exam = parsed.bySpace.find((s) => s.spaceId === SP_EXAM);
    expect(exam?.completion).toBe(0.76);
    expect(exam?.planned).toBe(630);
    expect(exam?.actual).toBe(515);
    const pers = parsed.bySpace.find((s) => s.spaceId === SP_PERS);
    expect(pers?.completion).toBe(0.6);

    // Reflections.
    expect(parsed.reflections.late).toEqual({ underestimated: 1 });
    expect(parsed.reflections.skipped).toEqual({ deprioritized: 1 });
    expect(parsed.reflections.early).toEqual({});

    // Routines.
    const math = parsed.routines.find((r) => r.routineId === RT_MATH);
    expect(math?.adherence).toBe(0.75);
    expect(math?.currentStreak).toBe(1);
    expect(math?.bestStreak).toBe(8);
    const phys = parsed.routines.find((r) => r.routineId === RT_PHYS);
    expect(phys?.adherence).toBe(0.33);
    expect(phys?.currentStreak).toBe(0);
    expect(phys?.bestStreak).toBe(4);

    // Templates.
    const templates = parsed.templates.filter((t) => t.fieldId !== 'tp');
    expect(templates).toEqual([
      { fieldId: 'ch', label: 'Chapter', type: 'text', values: ['4.2'] },
      { fieldId: 'pb', label: 'Problems solved', type: 'number', sum: 27, avg: 13.5, unit: null },
      { fieldId: 'df', label: 'Difficulty', type: 'rating', avg: 3.5 },
    ]);

    // Heatmap sums to actualMin and places done minutes at wall-clock hours.
    expect(parsed.heatmap.reduce((a, b) => a + b, 0)).toBe(625);
    expect(parsed.heatmap[0 * 24 + 10]).toBe(56); // Mon 10:00–11:00 share of the 11:20 finish
    expect(parsed.heatmap[0 * 24 + 11]).toBe(19); // Mon 11:00–11:20 remainder
    expect(parsed.heatmap[5 * 24 + 10]).toBe(60); // Sat 10:00–11:00 slice of the 3h mock test

    // Missed / rescheduled.
    expect(parsed.missedList.map((m) => m.title)).toEqual(['Submit scholarship', 'Call bank', 'Physics revision']);
    expect(parsed.rescheduledCount).toBe(2);

    // Insights (max 5, in rule order).
    expect(parsed.insights.map((i) => i.code)).toEqual(['target_gap', 'target_gap', 'routine_drop', 'routine_drop', 'completion_change']);

    // Full snapshot (validated above).
    expect(parsed).toMatchSnapshot();
  });
});

describe('computeWeeklyReport counted-set edge cases', () => {
  it('excludes not_needed skips from counted but reports them', () => {
    const input = baseInput();
    input.tasks = [
      task({ id: uuid(), title: 'A', spaceId: SP_EXAM, status: 'skipped', startAt: at('2026-12-07', '10:00'), endAt: at('2026-12-07', '10:30'), reflectionReason: 'not_needed' }),
      task({ id: uuid(), title: 'B', spaceId: SP_EXAM, status: 'done', startAt: at('2026-12-07', '11:00'), endAt: at('2026-12-07', '12:00'), finishedAt: at('2026-12-07', '12:00'), actualDurationMin: 60 }),
    ];
    const r = computeWeeklyReport(input);
    expect(r.headline.counts).toEqual({ done: 1, skipped: 0, notNeeded: 1, missed: 0 });
    expect(r.headline.completionTime).toBe(1);
    expect(r.headline.plannedMin).toBe(60);
  });

  it('counts an unplaced deadline-in-week task as not done', () => {
    const input = baseInput();
    input.tasks = [
      task({ id: uuid(), title: 'Due task', spaceId: SP_EXAM, status: 'unscheduled', estimateMin: 45, deadlineAt: at('2026-12-10', '23:59') }),
    ];
    const r = computeWeeklyReport(input);
    expect(r.headline.counts.missed).toBe(1);
    expect(r.headline.counts.done).toBe(0);
    expect(r.headline.plannedMin).toBe(45);
    expect(r.headline.completionTime).toBe(0);
  });

  it('ignores deadline tasks outside the week', () => {
    const input = baseInput();
    input.tasks = [
      task({ id: uuid(), title: 'Later', spaceId: SP_EXAM, status: 'unscheduled', estimateMin: 45, deadlineAt: at('2026-12-20', '23:59') }),
    ];
    const r = computeWeeklyReport(input);
    expect(r.headline.counts.missed).toBe(0);
    expect(r.headline.plannedMin).toBe(0);
  });

  it('counts unplaced flexible leftovers via period end', () => {
    const input = baseInput();
    input.tasks = [
      task({ id: uuid(), title: 'Flex', spaceId: SP_EXAM, status: 'scheduled', estimateMin: 90, routineId: RT_PHYS, periodEndAt: at('2026-12-10', '08:00') }),
      task({ id: uuid(), title: 'Flex next week', spaceId: SP_EXAM, status: 'scheduled', estimateMin: 90, routineId: RT_PHYS, periodEndAt: at('2026-12-21', '08:00') }),
    ];
    const r = computeWeeklyReport(input);
    expect(r.headline.counts.missed).toBe(1);
    expect(r.headline.plannedMin).toBe(90);
  });

  it('partial week only counts startAt < now and includes the current flexible period', () => {
    const input = baseInput();
    input.partial = true;
    input.now = at('2026-12-09', '15:00');
    input.tasks = [
      task({ id: uuid(), title: 'Started', spaceId: SP_EXAM, status: 'done', startAt: at('2026-12-07', '10:00'), endAt: at('2026-12-07', '11:00'), finishedAt: at('2026-12-07', '11:00'), actualDurationMin: 60 }),
      task({ id: uuid(), title: 'Future placed', spaceId: SP_EXAM, status: 'scheduled', startAt: at('2026-12-11', '10:00'), endAt: at('2026-12-11', '11:00') }),
      task({ id: uuid(), title: 'Ongoing flex', spaceId: SP_EXAM, status: 'scheduled', estimateMin: 90, routineId: RT_PHYS, periodEndAt: at('2026-12-13', '08:00') }),
    ];
    const r = computeWeeklyReport(input);
    expect(r.headline.counts.done).toBe(1);
    // Future placed task excluded; ongoing flexible period included.
    expect(r.headline.counts.missed).toBe(1);
    expect(r.headline.plannedMin).toBe(60 + 90);
  });
});

describe('computeWeeklyReport deltaPts', () => {
  it('is null without a previous report', () => {
    const input = baseInput();
    input.tasks = [task({ id: uuid(), title: 'A', spaceId: SP_EXAM, status: 'done', startAt: at('2026-12-07', '10:00'), endAt: at('2026-12-07', '11:00'), finishedAt: at('2026-12-07', '11:00'), actualDurationMin: 60 })];
    expect(computeWeeklyReport(input).headline.deltaPts).toBeNull();
  });

  it('is the rounded difference from the previous report', () => {
    const input = baseInput();
    input.tasks = [task({ id: uuid(), title: 'A', spaceId: SP_EXAM, status: 'done', startAt: at('2026-12-07', '10:00'), endAt: at('2026-12-07', '11:00'), finishedAt: at('2026-12-07', '11:00'), actualDurationMin: 60 })];
    input.previous = basePrevious(0.5);
    expect(computeWeeklyReport(input).headline.deltaPts).toBe(0.5);
  });
});

describe('computeWeeklyReport estimation bucket boundaries', () => {
  it('classifies ratios at every boundary', () => {
    const input = baseInput();
    const mk = (ratio: number): void => {
      const planned = 100;
      input.tasks.push(
        task({
          id: uuid(),
          title: `r${ratio}`,
          spaceId: SP_EXAM,
          status: 'done',
          startAt: at('2026-12-07', '09:00'),
          endAt: at('2026-12-07', '09:00') + planned * 60000,
          finishedAt: at('2026-12-07', '09:00') + planned * 60000,
          actualDurationMin: Math.round(planned * ratio),
        }),
      );
    };
    mk(0.49);
    mk(0.5);
    mk(0.79);
    mk(0.8);
    mk(1.2);
    mk(1.21);
    mk(1.5);
    mk(1.51);
    const buckets = Object.fromEntries(computeWeeklyReport(input).estimation.buckets.map((b) => [b.label, b.count]));
    expect(buckets).toEqual({ '<0.5': 1, '0.5-0.8': 2, '0.8-1.2': 2, '1.2-1.5': 2, '>1.5': 1 });
  });
});

describe('computeWeeklyReport template aggregates for every field type', () => {
  it('aggregates text, long_text, number, select, multi_select, checkbox, rating, duration', () => {
    const input = baseInput();
    const rtId = RT_MATH;
    input.tasks = [0, 1, 2].map((i) =>
      task({
        id: uuid(),
        title: `Note ${i}`,
        spaceId: SP_EXAM,
        status: 'done',
        startAt: at('2026-12-07', '09:00') + i * 60000,
        endAt: at('2026-12-07', '09:00') + i * 60000 + 3600000,
        finishedAt: at('2026-12-07', '09:00') + i * 60000 + 3600000,
        actualDurationMin: 60,
        routineId: rtId,
        templateValues: {
          txt: i === 0 ? 'Alpha' : i === 1 ? 'Beta' : 'Alpha',
          lng: i === 0 ? 'hello' : i === 1 ? '   ' : '',
          num: (i + 1) * 10,
          sel: i === 0 ? 'yes' : 'no',
          multi: i === 0 ? ['a', 'b'] : i === 1 ? ['b', 'c'] : [],
          chk: i !== 1,
          rat: [3, 5, 4][i],
          dur: i === 0 ? 30 : i === 1 ? 90 : 0,
        },
      }),
    );
    input.routines = [
      {
        id: rtId,
        title: 'Notes',
        mode: 'fixed',
        noteTemplate: [
          { id: 'txt', label: 'Text', type: 'text' },
          { id: 'lng', label: 'Long', type: 'long_text' },
          { id: 'num', label: 'Number', type: 'number', unit: 'h' },
          { id: 'sel', label: 'Select', type: 'select', options: ['yes', 'no'] },
          { id: 'multi', label: 'Multi', type: 'multi_select', options: ['a', 'b', 'c'] },
          { id: 'chk', label: 'Check', type: 'checkbox' },
          { id: 'rat', label: 'Rating', type: 'rating' },
          { id: 'dur', label: 'Duration', type: 'duration' },
        ],
        occurrences: [],
      },
    ];
    const agg = computeWeeklyReport(input).templates;
    const by = (id: string) => agg.find((a) => a.fieldId === id);
    expect(by('txt')).toEqual({ fieldId: 'txt', label: 'Text', type: 'text', values: ['Alpha', 'Beta'] });
    expect(by('lng')).toEqual({ fieldId: 'lng', label: 'Long', type: 'long_text', count: 1 });
    expect(by('num')).toEqual({ fieldId: 'num', label: 'Number', type: 'number', sum: 60, avg: 20, unit: 'h' });
    expect(by('sel')).toEqual({ fieldId: 'sel', label: 'Select', type: 'select', counts: [{ value: 'yes', count: 1 }, { value: 'no', count: 2 }] });
    expect(by('multi')).toEqual({ fieldId: 'multi', label: 'Multi', type: 'multi_select', counts: [{ value: 'a', count: 1 }, { value: 'b', count: 2 }, { value: 'c', count: 1 }] });
    expect(by('chk')).toEqual({ fieldId: 'chk', label: 'Check', type: 'checkbox', trueCount: 2, total: 3 });
    expect(by('rat')).toEqual({ fieldId: 'rat', label: 'Rating', type: 'rating', avg: 4 });
    expect(by('dur')).toEqual({ fieldId: 'dur', label: 'Duration', type: 'duration', sumMin: 120 });
  });
});

describe('computeWeeklyReport heatmap logical-day hours', () => {
  it('places an item at 00:30 into wall-clock hour 0 of the previous logical day', () => {
    const input = baseInput();
    // Tuesday 00:30 belongs to Monday's logical day (day start 08:00).
    input.tasks = [
      task({
        id: uuid(),
        title: 'Night item',
        spaceId: SP_EXAM,
        status: 'done',
        startAt: at('2026-12-08', '00:00'),
        endAt: at('2026-12-08', '00:30'),
        finishedAt: at('2026-12-08', '00:30'),
        actualDurationMin: 30,
      }),
    ];
    const heatmap = computeWeeklyReport(input).heatmap;
    expect(heatmap[0 * 24 + 0]).toBe(30);
  });
});

describe('computeWeeklyReport insight thresholds', () => {
  const doneWithRatio = (input: ComputeWeeklyReportInput, ratio: number, count: number): void => {
    for (let i = 0; i < count; i++) {
      input.tasks.push(
        task({
          id: uuid(),
          title: `t${i}`,
          spaceId: SP_EXAM,
          status: 'done',
          startAt: at('2026-12-07', '09:00') + i * 60000,
          endAt: at('2026-12-07', '09:00') + i * 60000 + 6000000,
          finishedAt: at('2026-12-07', '09:00') + i * 60000 + 6000000,
          actualDurationMin: Math.round(100 * ratio),
        }),
      );
    }
  };
  const codes = (input: ComputeWeeklyReportInput): string[] => computeWeeklyReport(input).insights.map((i) => i.code);

  it('underestimate: fires when ≥5 done and median ratio ≥1.25', () => {
    const input = baseInput();
    doneWithRatio(input, 1.5, 5);
    expect(codes(input)).toContain('underestimate');
  });
  it('underestimate: does not fire below 1.25', () => {
    const input = baseInput();
    doneWithRatio(input, 1.24, 5);
    expect(codes(input)).not.toContain('underestimate');
  });
  it('overestimate: fires when ≥5 done and median ratio ≤0.8', () => {
    const input = baseInput();
    doneWithRatio(input, 0.7, 5);
    expect(codes(input)).toContain('overestimate');
  });
  it('overestimate: does not fire above 0.8', () => {
    const input = baseInput();
    doneWithRatio(input, 0.81, 5);
    expect(codes(input)).not.toContain('overestimate');
  });

  it('top_skip_reason: fires at ≥3, not below', () => {
    const fire = baseInput();
    fire.tasks = [1, 2, 3].map((i) =>
      task({ id: uuid(), title: `s${i}`, spaceId: SP_EXAM, status: 'skipped', startAt: at('2026-12-07', '09:00') + i * 60000, endAt: at('2026-12-07', '09:00') + i * 60000 + 600000, reflectionReason: 'no_time' }),
    );
    expect(codes(fire)).toContain('top_skip_reason');
    const no = baseInput();
    no.tasks = [1, 2].map((i) =>
      task({ id: uuid(), title: `s${i}`, spaceId: SP_EXAM, status: 'skipped', startAt: at('2026-12-07', '09:00') + i * 60000, endAt: at('2026-12-07', '09:00') + i * 60000 + 600000, reflectionReason: 'no_time' }),
    );
    expect(codes(no)).not.toContain('top_skip_reason');
  });

  it('target_gap: fires outside 80–120%, not within', () => {
    const fire = baseInput();
    fire.spaces = fire.spaces.map((s) => (s.id === SP_EXAM ? { ...s, weeklyTargetMin: 100 } : { ...s, weeklyTargetMin: null }));
    fire.tasks = [task({ id: uuid(), title: 'Under', spaceId: SP_EXAM, status: 'done', startAt: at('2026-12-07', '09:00'), endAt: at('2026-12-07', '10:00'), finishedAt: at('2026-12-07', '10:00'), actualDurationMin: 79 })];
    expect(codes(fire)).toContain('target_gap');
    const ok = baseInput();
    ok.spaces = ok.spaces.map((s) => (s.id === SP_EXAM ? { ...s, weeklyTargetMin: 100 } : { ...s, weeklyTargetMin: null }));
    ok.tasks = [task({ id: uuid(), title: 'Ok', spaceId: SP_EXAM, status: 'done', startAt: at('2026-12-07', '09:00'), endAt: at('2026-12-07', '10:00'), finishedAt: at('2026-12-07', '10:00'), actualDurationMin: 90 })];
    expect(codes(ok)).not.toContain('target_gap');
  });

  it('routine_drop: fires on ≥20pt drop with ≥3 occurrences, not otherwise', () => {
    const fire = baseInput();
    fire.tasks = [];
    fire.routines = [
      {
        id: RT_MATH,
        title: 'Math',
        mode: 'fixed',
        noteTemplate: [],
        occurrences: [
          { status: 'done', at: at('2026-12-07', '10:00') },
          { status: 'done', at: at('2026-12-08', '10:00') },
          { status: 'scheduled', at: at('2026-12-09', '10:00') },
        ],
      },
    ];
    fire.previous = { ...basePrevious(1), routines: [{ routineId: RT_MATH, title: 'Math', adherence: 1, currentStreak: 0, bestStreak: 0 }] };
    expect(codes(fire)).toContain('routine_drop');

    const no = baseInput();
    no.routines = [
      {
        id: RT_MATH,
        title: 'Math',
        mode: 'fixed',
        noteTemplate: [],
        occurrences: [
          { status: 'done', at: at('2026-12-07', '10:00') },
          { status: 'done', at: at('2026-12-08', '10:00') },
          { status: 'done', at: at('2026-12-09', '10:00') },
        ],
      },
    ];
    no.previous = { ...basePrevious(1), routines: [{ routineId: RT_MATH, title: 'Math', adherence: 0.9, currentStreak: 0, bestStreak: 0 }] };
    expect(codes(no)).not.toContain('routine_drop');
  });

  it('best_hours: fires when a 2-hour window holds ≥30% of done minutes (≥5 done)', () => {
    const fire = baseInput();
    for (let i = 0; i < 5; i++) {
      fire.tasks.push(
        task({
          id: uuid(),
          title: `w${i}`,
          spaceId: SP_EXAM,
          status: 'done',
          startAt: at('2026-12-07', '09:00') + i * 60000,
          endAt: at('2026-12-07', '09:00') + i * 60000 + 3600000,
          finishedAt: at('2026-12-07', '09:00') + i * 60000 + 3600000,
          actualDurationMin: 30,
        }),
      );
    }
    expect(codes(fire)).toContain('best_hours');
  });
  it('best_hours: does not fire when minutes are spread out', () => {
    const no = baseInput();
    // 7 tasks at 7 distinct hours → max 2-hour window (60m) < 30% of total (63m).
    for (let i = 0; i < 7; i++) {
      no.tasks.push(
        task({
          id: uuid(),
          title: `s${i}`,
          spaceId: SP_EXAM,
          status: 'done',
          startAt: at('2026-12-07', `${String(9 + i).padStart(2, '0')}:00`),
          endAt: at('2026-12-07', `${String(10 + i).padStart(2, '0')}:00`),
          finishedAt: at('2026-12-07', `${String(10 + i).padStart(2, '0')}:00`),
          actualDurationMin: 30,
        }),
      );
    }
    expect(codes(no)).not.toContain('best_hours');
  });

  it('completion_change: fires when |deltaPts| ≥10, not otherwise', () => {
    const fire = baseInput();
    fire.tasks = [task({ id: uuid(), title: 'A', spaceId: SP_EXAM, status: 'done', startAt: at('2026-12-07', '09:00'), endAt: at('2026-12-07', '10:00'), finishedAt: at('2026-12-07', '10:00'), actualDurationMin: 60 })];
    fire.previous = basePrevious(0.5);
    expect(codes(fire)).toContain('completion_change');
    const no = baseInput();
    no.tasks = [task({ id: uuid(), title: 'A', spaceId: SP_EXAM, status: 'done', startAt: at('2026-12-07', '09:00'), endAt: at('2026-12-07', '10:00'), finishedAt: at('2026-12-07', '10:00'), actualDurationMin: 60 })];
    no.previous = basePrevious(0.95);
    expect(codes(no)).not.toContain('completion_change');
  });
});

function basePrevious(completionTime: number): WeeklyReportData {
  return {
    headline: { completionTime, completionCount: completionTime, plannedMin: 0, actualMin: 0, deltaPts: null, counts: { done: 0, skipped: 0, notNeeded: 0, missed: 0 } },
    bySpace: [],
    estimation: { buckets: [], topUnder: [], topOver: [] },
    reflections: { early: {}, late: {}, skipped: {} },
    routines: [],
    templates: [],
    heatmap: [],
    missedList: [],
    rescheduledCount: 0,
    insights: [],
  };
}