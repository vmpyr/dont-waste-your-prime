import { describe, expect, it } from 'vitest';
import type { WeeklyReportData } from '@prime/contracts';
import { renderReportMarkdown } from './markdown.ts';

const sample: WeeklyReportData = {
  headline: {
    completionTime: 0.76,
    completionCount: 0.67,
    plannedMin: 765,
    actualMin: 625,
    deltaPts: 0.16,
    counts: { done: 8, skipped: 1, notNeeded: 1, missed: 3 },
  },
  bySpace: [
    {
      spaceId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      name: 'Competitive Exam',
      color: 'indigo',
      planned: 630,
      actual: 515,
      target: 1200,
      completion: 0.76,
      projects: [{ projectId: '11111111-1111-4111-8111-111111111111', name: 'Math', color: 'orange', planned: 120, actual: 105, target: null, completion: 1 }],
    },
  ],
  estimation: {
    buckets: [
      { label: '<0.5', count: 1 },
      { label: '0.5-0.8', count: 1 },
      { label: '0.8-1.2', count: 4 },
      { label: '1.2-1.5', count: 1 },
      { label: '>1.5', count: 1 },
    ],
    topUnder: [{ taskId: '00000000-0000-4000-8000-000000000001', title: 'Chemistry drill', ratio: 2.17, plannedMin: 60, actualMin: 130 }],
    topOver: [],
  },
  reflections: { early: {}, late: { underestimated: 1 }, skipped: { deprioritized: 1 } },
  routines: [{ routineId: '44444444-4444-4444-8444-444444444444', title: 'Math practice', adherence: 0.75, currentStreak: 1, bestStreak: 8 }],
  templates: [
    { fieldId: 'pb', label: 'Problems solved', type: 'number', sum: 27, avg: 13.5, unit: null },
    { fieldId: 'df', label: 'Difficulty', type: 'rating', avg: 3.5 },
  ],
  heatmap: new Array(168).fill(0),
  missedList: [{ taskId: '00000000-0000-4000-8000-000000000002', title: 'Call bank', missedAt: 0, routineId: null }],
  rescheduledCount: 2,
  insights: [
    { code: 'completion_change', params: { delta: 16 }, basedOn: 0.16 },
    { code: 'best_hours', params: { hourStart: 9 }, basedOn: 8 },
  ],
};

describe('renderReportMarkdown', () => {
  it('renders headings, headline numbers, tables, and insights', () => {
    const md = renderReportMarkdown(sample, {
      weekLabel: 'Dec 7–13, 2026',
      insightText: (code, params) => `INSIGHT:${code}:${String(params.space ?? params.delta ?? params.hourStart)}`,
    });
    expect(md).toContain('# Weekly report — Dec 7–13, 2026');
    expect(md).toContain('76%');
    expect(md).toContain('12h 45m'); // 765 min planned
    expect(md).toContain('10h 25m'); // 625 min actual
    expect(md).toContain('+16 pts');
    expect(md).toContain('Competitive Exam');
    expect(md).toContain('Math');
    expect(md).toContain('underestimated 1');
    expect(md).toContain('Math practice');
    expect(md).toContain('Problems solved');
    expect(md).toContain('Call bank');
    expect(md).toContain('INSIGHT:completion_change:16');
    expect(md).toContain('INSIGHT:best_hours:9');
  });

  it('falls back to English insight copy without a translator', () => {
    const md = renderReportMarkdown(sample, { weekLabel: 'Dec 7–13' });
    expect(md).toContain('moved by 16 points');
    expect(md).toContain('most productive 2-hour window is around 9:00');
  });
});