import { describe, expect, it } from 'vitest';
import type { BlockDTO, Interval } from '@prime/contracts';
import { toInstant } from '../time/helpers.ts';
import { applyRejection, learnBreaks, type LearnBreaksInput } from './learn.ts';
import { makeSettings } from './test-utils.ts';

const ber = 'Europe/Berlin';
const settings = makeSettings();
const now = toInstant('2026-12-16', '15:12', ber);

// A Wednesday lunch pattern: used 11:00–12:30 and 13:15–14:00 → empty 12:30–13:15.
function lunchWed(date: string): { date: string; used: Interval[] } {
  return {
    date,
    used: [
      { from: toInstant(date, '11:00', ber), to: toInstant(date, '12:30', ber) },
      { from: toInstant(date, '13:15', ber), to: toInstant(date, '14:00', ber) },
    ],
  };
}

const threeWeeksLunch = [lunchWed('2026-11-25'), lunchWed('2026-12-02'), lunchWed('2026-12-09')];

function block(over: Partial<BlockDTO>): BlockDTO {
  return {
    id: 'b1',
    kind: 'learned',
    name: 'Break?',
    weekdays: [3],
    start: '12:30',
    end: '13:15',
    confidence: 0.75,
    source: 'history',
    suppressed: false,
    createdAt: 0,
    updatedAt: 0,
    version: 1,
    ...over,
  };
}

function learnInput(over: Partial<LearnBreaksInput> = {}): LearnBreaksInput {
  const input: LearnBreaksInput = {
    now,
    tz: ber,
    settings,
    history: [],
    existingLearned: [],
    suppressed: [],
  };
  return { ...input, ...over };
}

describe('learnBreaks', () => {
  it('detects a lunch window on ≥3 of 4 weeks and names it Lunch?', () => {
    // only 3 of the 4 Wednesdays have the lunch (today has none)
    const res = learnBreaks(learnInput({ history: threeWeeksLunch }));
    expect(res.upserts).toHaveLength(1);
    const u = res.upserts[0] as NonNullable<typeof res.upserts>[number];
    expect(u.name).toBe('Lunch?');
    expect(u.weekdays).toEqual([3]);
    expect(u.start).toBe('12:30');
    expect(u.end).toBe('13:15');
    expect(u.source).toBe('history');
    expect(u.kind).toBe('learned');
  });

  it('computes confidence = (hits/Y) × meanOverlapRatio', () => {
    // 3 of 4 weeks have the lunch, all fully matching the final window → 3/4 = 0.75
    const res = learnBreaks(learnInput({ history: threeWeeksLunch }));
    expect(res.upserts[0]?.confidence).toBe(0.75);
  });

  it('does not emit a candidate when present on fewer than X days', () => {
    // only 2 Wednesdays have lunch
    const res = learnBreaks(learnInput({ history: [lunchWed('2026-12-02'), lunchWed('2026-12-09')] }));
    expect(res.upserts).toHaveLength(0);
  });

  it('merges candidates across weekdays into one block with a weekday set', () => {
    // same window on Wed (3) and Fri (5)
    const history = [
      lunchWed('2026-11-25'),
      lunchWed('2026-12-02'),
      lunchWed('2026-12-09'),
      {
        date: '2026-12-11', // Fri
        used: [
          { from: toInstant('2026-12-11', '11:00', ber), to: toInstant('2026-12-11', '12:30', ber) },
          { from: toInstant('2026-12-11', '13:15', ber), to: toInstant('2026-12-11', '14:00', ber) },
        ],
      },
      {
        date: '2026-12-04', // Fri
        used: [
          { from: toInstant('2026-12-04', '11:00', ber), to: toInstant('2026-12-04', '12:30', ber) },
          { from: toInstant('2026-12-04', '13:15', ber), to: toInstant('2026-12-04', '14:00', ber) },
        ],
      },
      {
        date: '2026-11-27', // Fri
        used: [
          { from: toInstant('2026-11-27', '11:00', ber), to: toInstant('2026-11-27', '12:30', ber) },
          { from: toInstant('2026-11-27', '13:15', ber), to: toInstant('2026-11-27', '14:00', ber) },
        ],
      },
    ];
    const res = learnBreaks(learnInput({ history }));
    expect(res.upserts).toHaveLength(1);
    const u = res.upserts[0] as NonNullable<typeof res.upserts>[number];
    expect(u.weekdays).toEqual([3, 5]);
  });

  it('updates an existing matching learned block (keeps its id)', () => {
    const existing = block({ id: 'b1', confidence: 0.5 });
    const res = learnBreaks(learnInput({ history: threeWeeksLunch, existingLearned: [existing] }));
    expect(res.upserts[0]?.id).toBe('b1');
    expect(res.upserts[0]?.confidence).toBe(0.75);
  });

  it('skips creating a block that matches a suppressed one', () => {
    const suppressed = block({ id: 's1', suppressed: true });
    const res = learnBreaks(
      learnInput({ history: [...threeWeeksLunch, lunchWed('2026-12-16')], suppressed: [suppressed] }),
    );
    expect(res.upserts).toHaveLength(0);
  });

  it('decays a stale learned block and removes it below 0.4', () => {
    // updated 10 weeks ago, confidence 0.9 → 0.9 - 0.1*10 = -0.1 → removed
    const stale = block({ id: 'old', confidence: 0.9, updatedAt: now - 10 * 7 * 24 * 3600 * 1000 });
    const res = learnBreaks(learnInput({ history: [], existingLearned: [stale] }));
    expect(res.removals.map((b) => b.id)).toContain('old');
  });

  it('decays a stale block but keeps it above the threshold', () => {
    // updated 6 weeks ago, confidence 0.9 → 0.9 - 0.6 = 0.3 < 0.4 → removed
    const stale = block({ id: 'old', confidence: 0.9, updatedAt: now - 6 * 7 * 24 * 3600 * 1000 });
    const res = learnBreaks(learnInput({ history: [], existingLearned: [stale] }));
    expect(res.removals.map((b) => b.id)).toContain('old');
  });
});

describe('applyRejection', () => {
  it('creates a rejection block at 0.6 confidence', () => {
    const u = applyRejection(
      [],
      { startAt: toInstant('2026-12-17', '09:08', ber), endAt: toInstant('2026-12-17', '09:43', ber) },
      ber,
      settings,
    );
    expect(u.source).toBe('rejection');
    expect(u.weekdays).toEqual([4]); // Thu
    expect(u.start).toBe('09:15'); // rounded to 15m
    expect(u.end).toBe('09:45');
    expect(u.confidence).toBe(0.6);
    expect(u.id).toBeUndefined();
  });

  it('strengthens an overlapping rejection by +0.15 capped at 0.95', () => {
    const existing = block({ id: 'r1', source: 'rejection', weekdays: [4], start: '09:00', end: '10:00', confidence: 0.6 });
    const u = applyRejection(
      [existing],
      { startAt: toInstant('2026-12-17', '09:15', ber), endAt: toInstant('2026-12-17', '09:45', ber) },
      ber,
      settings,
    );
    expect(u.id).toBe('r1');
    expect(u.confidence).toBe(0.75);

    const nearCap = block({ id: 'r2', source: 'rejection', weekdays: [4], start: '09:00', end: '10:00', confidence: 0.9 });
    const u2 = applyRejection(
      [nearCap],
      { startAt: toInstant('2026-12-17', '09:15', ber), endAt: toInstant('2026-12-17', '09:45', ber) },
      ber,
      settings,
    );
    expect(u2.confidence).toBe(0.95);
  });

  it('merges a rejection into an overlapping history block instead of duplicating it', () => {
    const existing = block({ id: 'h1', source: 'history', weekdays: [4], start: '09:00', end: '09:30', confidence: 0.6 });
    const u = applyRejection(
      [existing],
      { startAt: toInstant('2026-12-17', '09:15', ber), endAt: toInstant('2026-12-17', '09:45', ber) },
      ber,
      settings,
    );
    expect(u.id).toBe('h1');
    expect(u.source).toBe('history');
    // The block extends to the union of both windows.
    expect(u.start).toBe('09:00');
    expect(u.end).toBe('09:45');
    expect(u.confidence).toBe(0.75);
  });
});