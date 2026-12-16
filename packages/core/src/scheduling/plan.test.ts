import { describe, expect, it } from 'vitest';
import type { Interval } from '@prime/contracts';
import { addDays, toInstant } from '../time/helpers.ts';
import { planDayWeek, type PlanInput, type PlanItem } from './plan.ts';
import type { SuggestTask } from './suggest.ts';
import { makeSettings } from './test-utils.ts';

const ber = 'Europe/Berlin';
const settings = makeSettings();
const now = toInstant('2026-12-16', '15:12', ber);

function item(id: string, task: Partial<SuggestTask>, extra: Partial<PlanItem> = {}): PlanItem {
  return {
    id,
    task: { id, durationMin: 60, priority: 3, spaceId: 'exam', ...task },
    ...extra,
  };
}

function planInput(over: Partial<PlanInput> = {}): PlanInput {
  const input: PlanInput = {
    scope: 'week',
    now,
    tz: ber,
    settings,
    items: [],
    context: { busy: [], hardBlocks: [], softBlocks: [], productivity: new Array(672).fill(0) },
  };
  return { ...input, ...over };
}

describe('planDayWeek', () => {
  it('places flexible occurrences first, then sorted backlog', () => {
    const inp = planInput({
      items: [
        item('a', { durationMin: 30, priority: 2 }),
        item('b', { durationMin: 30, priority: 1, periodKey: 'W:2026-12-14', routineId: 'r1' }),
        item('c', { durationMin: 30, priority: 1 }),
      ],
    });
    const res = planDayWeek(inp);
    expect(res.proposals.map((p) => p.taskId)).toEqual(['b', 'c', 'a']);
    expect(res.unfit).toHaveLength(0);
  });

  it('adds accepted placements as ghosts so later items do not overlap', () => {
    const inp = planInput({
      items: [
        item('a', { durationMin: 60 }),
        item('b', { durationMin: 60 }),
        item('c', { durationMin: 60 }),
      ],
    });
    const res = planDayWeek(inp);
    expect(res.proposals).toHaveLength(3);
    for (let i = 0; i < res.proposals.length; i++) {
      const p = res.proposals[i] as (typeof res.proposals)[number];
      for (let j = i + 1; j < res.proposals.length; j++) {
        const o = res.proposals[j] as (typeof res.proposals)[number];
        const overlap = Math.max(0, Math.min(p.endAt, o.endAt) - Math.max(p.startAt, o.startAt));
        expect(overlap).toBe(0);
      }
    }
  });

  it('reports no_slot_before_deadline when a deadline cannot be met', () => {
    const inp = planInput({
      items: [item('a', { durationMin: 30, priority: 1, deadlineAt: toInstant('2026-12-16', '16:00', ber) })],
      context: {
        busy: [{ from: now, to: toInstant('2026-12-17', '00:00', ber) }],
        hardBlocks: [],
        softBlocks: [],
        productivity: new Array(672).fill(0),
      },
    });
    const res = planDayWeek(inp);
    expect(res.proposals).toHaveLength(0);
    expect(res.unfit.map((u) => u.reason)).toContain('no_slot_before_deadline');
  });

  it('reports too_long when the task cannot fit any free span', () => {
    const busy: Interval[] = [];
    for (let i = 0; i < 7; i++) {
      const day = addDays('2026-12-16', i);
      busy.push({ from: toInstant(day, '08:00', ber), to: toInstant(day, '12:00', ber) });
      busy.push({ from: toInstant(day, '13:00', ber), to: toInstant(addDays(day, 1), '00:00', ber) });
    }
    const inp = planInput({
      items: [item('a', { durationMin: 6 * 60 })],
      context: { busy, hardBlocks: [], softBlocks: [], productivity: new Array(672).fill(0) },
    });
    const res = planDayWeek(inp);
    expect(res.proposals).toHaveLength(0);
    expect(res.unfit[0]?.reason).toBe('too_long');
  });

  it('reports no_free_slot when free time is excluded by minGap', () => {
    const busy: Interval[] = [];
    for (const d of ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23']) {
      busy.push({ from: toInstant(d, '08:00', ber), to: toInstant(addDays(d, 1), '00:00', ber) });
    }
    busy.push({ from: now, to: toInstant('2026-12-17', '00:00', ber) });
    const inp = planInput({
      items: [item('a', { durationMin: 120, minGapDays: 1 })],
      context: {
        busy,
        hardBlocks: [],
        softBlocks: [],
        productivity: new Array(672).fill(0),
        siblingOccurrences: { a: [{ from: toInstant('2026-12-17', '10:00', ber), to: toInstant('2026-12-17', '11:30', ber) }] },
      },
    });
    const res = planDayWeek(inp);
    expect(res.proposals).toHaveLength(0);
    expect(res.unfit[0]?.reason).toBe('no_free_slot');
  });

  it('applies onlyHighPriority and onlyDeadlines filters', () => {
    const items = [
      item('p1', { priority: 1 }),
      item('p3', { priority: 3 }),
      item('deadline', { priority: 3, deadlineAt: toInstant('2026-12-20', '12:00', ber) }),
    ];
    const highOnly = planDayWeek(planInput({ items, filters: { onlyHighPriority: true } }));
    expect(highOnly.proposals.map((p) => p.taskId)).toEqual(['p1']);

    const deadlineOnly = planDayWeek(planInput({ items, filters: { onlyDeadlines: true } }));
    expect(deadlineOnly.proposals.map((p) => p.taskId)).toEqual(['deadline']);
  });
});