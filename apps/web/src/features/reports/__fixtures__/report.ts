// Local report fixtures for tests + fixture-mode visual checks (shared
// fixtures only register the reports list, not the detail/preflight endpoints).
import type {
  LocalDate,
  PreflightResponse,
  TaskDTO,
  WeeklyReportDTO,
} from '@prime/contracts';

const TZ = 'Europe/Berlin';

function at(date: string, hhmm: string): number {
  const [hh, mm] = hhmm.split(':').map(Number) as [number, number];
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Temporal.ZonedDateTime.from({ timeZone: TZ, year: y, month: m, day: d, hour: hh, minute: mm })
    .epochMilliseconds;
}

/** Heatmap of 7×24 cells: 30–60 completed minutes in the day-zone hours. */
function sampleHeatmap(): number[] {
  const cells = new Array<number>(168).fill(0);
  const spots: Array<[row: number, hour: number, min: number]> = [
    [0, 7, 30], [0, 9, 60], [0, 10, 30], [0, 14, 60], [0, 16, 30],
    [1, 9, 60], [1, 10, 60], [1, 11, 50], [1, 14, 45],
    [2, 7, 30], [2, 9, 60], [2, 10, 30], [2, 22, 60],
    [3, 9, 60], [3, 10, 60], [3, 11, 10], [3, 18, 30],
    [4, 7, 30], [4, 9, 60], [4, 10, 30], [4, 14, 45],
    [5, 9, 60], [5, 10, 60], [5, 11, 60],
    [6, 9, 40], [6, 18, 30],
  ];
  for (const [row, hour, min] of spots) cells[row * 24 + hour] = min;
  return cells;
}

/** The default report (week Dec 7–13, stale, generated Mon 08:12). */
export const REPORT_FIXTURE: WeeklyReportDTO = {
  id: 'rep-2026-12-07',
  weekStart: '2026-12-07',
  fromAt: at('2026-12-07', '00:00'),
  toAt: at('2026-12-14', '00:00'),
  partial: false,
  generatedAt: at('2026-12-14', '08:12'),
  stale: true,
  data: {
    headline: {
      completionTime: 0.78,
      completionCount: 0.71,
      plannedMin: 1320,
      actualMin: 1180,
      deltaPts: 0.14,
      counts: { done: 23, skipped: 4, notNeeded: 1, missed: 2 },
    },
    bySpace: [
      {
        spaceId: 'sp-exam', name: 'Competitive Exam', color: 'indigo',
        planned: 960, actual: 850, target: 1200, completion: 0.81,
        projects: [
          { projectId: 'pr-math', name: 'Math', color: 'orange', planned: 360, actual: 320, target: null, completion: 0.89 },
          { projectId: 'pr-physics', name: 'Physics', color: 'teal', planned: 360, actual: 340, target: null, completion: 0.94 },
          { projectId: 'pr-chem', name: 'Chemistry', color: 'pink', planned: 240, actual: 190, target: null, completion: 0.79 },
        ],
      },
      {
        spaceId: 'sp-fitness', name: 'Fitness', color: 'green',
        planned: 210, actual: 180, target: 240, completion: 0.86, projects: [],
      },
      {
        spaceId: 'sp-personal', name: 'Personal', color: 'blue',
        planned: 150, actual: 150, target: null, completion: 0.72, projects: [],
      },
    ],
    estimation: {
      buckets: [
        { label: '<0.5', count: 2 },
        { label: '0.5-0.8', count: 4 },
        { label: '0.8-1.2', count: 11 },
        { label: '1.2-1.5', count: 5 },
        { label: '>1.5', count: 1 },
      ],
      topUnder: [
        { taskId: 't-1', title: 'Integration by parts drills', ratio: 1.44, plannedMin: 90, actualMin: 130 },
        { taskId: 't-2', title: 'Physics HW ch. 6', ratio: 1.42, plannedMin: 120, actualMin: 170 },
      ],
      topOver: [
        { taskId: 't-3', title: 'Read chapter 3 summary', ratio: 0.58, plannedMin: 60, actualMin: 35 },
      ],
    },
    reflections: {
      early: { productive: 3, overestimated: 2, cut_short: 1 },
      late: { underestimated: 4, distracted: 2, scope_grew: 1 },
      skipped: { no_time: 2, deprioritized: 1, not_needed: 1 },
    },
    routines: [
      { routineId: 'rt-math', title: 'Math practice', adherence: 0.86, currentStreak: 6, bestStreak: 9 },
      { routineId: 'rt-run', title: 'Morning run', adherence: 0.67, currentStreak: 1, bestStreak: 5 },
      { routineId: 'rt-rev', title: 'Physics revision', adherence: 1, currentStreak: 3, bestStreak: 3 },
    ],
    templates: [
      { fieldId: 'f-chapters', label: 'Chapters', type: 'text', values: ['4.2', '4.3', '5.1'] },
      { fieldId: 'f-notes', label: 'Key takeaways', type: 'long_text', count: 3 },
      { fieldId: 'f-problems', label: 'Problems solved', type: 'number', sum: 86, avg: 28.7, unit: null },
      { fieldId: 'f-pace', label: 'Pace', type: 'select', counts: [{ value: 'steady', count: 5 }, { value: 'rushed', count: 2 }] },
      { fieldId: 'f-topics', label: 'Topics covered', type: 'multi_select', counts: [{ value: 'integrals', count: 4 }, { value: 'series', count: 3 }] },
      { fieldId: 'f-practiced', label: 'Practiced', type: 'checkbox', trueCount: 6, total: 7 },
      { fieldId: 'f-difficulty', label: 'Difficulty', type: 'rating', avg: 3.4 },
      { fieldId: 'f-deep', label: 'Deep work', type: 'duration', sumMin: 260 },
    ],
    heatmap: sampleHeatmap(),
    missedList: [
      { taskId: 't-m1', title: 'Call bank about card', missedAt: at('2026-12-08', '11:45'), routineId: null },
      { taskId: 't-m2', title: 'Morning run', missedAt: at('2026-12-09', '08:15'), routineId: 'rt-run' },
    ],
    rescheduledCount: 5,
    insights: [
      { code: 'underestimate', params: { space: 'Physics' }, basedOn: 9 },
      { code: 'overestimate', params: { space: 'Chemistry' }, basedOn: 6 },
      { code: 'top_skip_reason', params: { reason: 'no_time' }, basedOn: 4 },
      { code: 'target_gap', params: { space: 'Fitness', actual: 180, target: 240, pct: 75 }, basedOn: 'Fitness' },
      { code: 'routine_drop', params: { routine: 'Morning run' }, basedOn: 4 },
      { code: 'best_hours', params: { hourStart: 9 }, basedOn: 12 },
      { code: 'completion_change', params: { delta: 14 }, basedOn: 0.14 },
    ],
  },
};

/** Pre-flight leftovers for the current week (sample rows). */
export const PREFLIGHT_TASKS: TaskDTO[] = [
  {
    id: 'wz-1', spaceId: 'sp-personal', projectId: null, title: 'Call bank about card',
    notesMd: '', templateValues: {}, estimateMin: 15,
    startAt: at('2026-12-15', '11:00'), endAt: at('2026-12-15', '11:15'),
    deadlineAt: null, deadlineAllDay: false, priority: 3, status: 'scheduled',
    remindersMode: 'inherit', reminders: [], routineId: null, occurrenceDate: null,
    periodKey: null, detached: false, completion: null, missed: true,
    missedAt: at('2026-12-15', '11:45'), autoSkipAt: null, nightPlaced: false,
    hasNotes: false, timerRunning: false, version: 1, updatedAt: at('2026-12-15', '11:45'),
  },
  {
    id: 'wz-2', spaceId: 'sp-fitness', projectId: null, title: 'Morning run',
    notesMd: '', templateValues: {}, estimateMin: 30,
    startAt: at('2026-12-16', '07:15'), endAt: at('2026-12-16', '07:45'),
    deadlineAt: null, deadlineAllDay: false, priority: 3, status: 'scheduled',
    remindersMode: 'inherit', reminders: [], routineId: 'rt-run', occurrenceDate: '2026-12-16',
    periodKey: null, detached: false, completion: null, missed: true,
    missedAt: at('2026-12-16', '08:15'), autoSkipAt: at('2026-12-16', '23:15'),
    nightPlaced: false, hasNotes: false, timerRunning: false, version: 1,
    updatedAt: at('2026-12-16', '08:15'),
  },
  {
    id: 'wz-3', spaceId: 'sp-exam', projectId: null, title: 'Submit scholarship form',
    notesMd: '', templateValues: {}, estimateMin: 30,
    startAt: null, endAt: null, deadlineAt: at('2026-12-15', '23:59'), deadlineAllDay: true,
    priority: 1, status: 'unscheduled', remindersMode: 'inherit', reminders: [],
    routineId: null, occurrenceDate: null, periodKey: null, detached: false,
    completion: null, missed: true, missedAt: at('2026-12-15', '23:59'),
    autoSkipAt: null, nightPlaced: false, hasNotes: false, timerRunning: false,
    version: 1, updatedAt: at('2026-12-15', '23:59'),
  },
  {
    id: 'wz-4', spaceId: 'sp-exam', projectId: 'pr-physics', title: 'Physics revision',
    notesMd: '', templateValues: {}, estimateMin: 90,
    startAt: null, endAt: null, deadlineAt: null, deadlineAllDay: false,
    priority: 3, status: 'unscheduled', remindersMode: 'inherit', reminders: [],
    routineId: 'rt-rev', occurrenceDate: null, periodKey: 'W:2026-12-14', detached: false,
    completion: null, missed: false, missedAt: null, autoSkipAt: null,
    nightPlaced: false, hasNotes: false, timerRunning: false, version: 1,
    updatedAt: at('2026-12-14', '09:00'),
  },
  {
    id: 'wz-5', spaceId: 'sp-exam', projectId: 'pr-physics', title: 'Physics revision',
    notesMd: '', templateValues: {}, estimateMin: 90,
    startAt: null, endAt: null, deadlineAt: null, deadlineAllDay: false,
    priority: 3, status: 'unscheduled', remindersMode: 'inherit', reminders: [],
    routineId: 'rt-rev', occurrenceDate: null, periodKey: 'W:2026-12-14', detached: false,
    completion: null, missed: false, missedAt: null, autoSkipAt: null,
    nightPlaced: false, hasNotes: false, timerRunning: false, version: 1,
    updatedAt: at('2026-12-14', '09:00'),
  },
];

/** Clone the fixture for a different weekStart (fixture-mode detail route). */
export function fixtureReportFor(weekStart: LocalDate): WeeklyReportDTO {
  const from = Temporal.PlainDate.from(weekStart);
  const to = from.add({ days: 7 });
  const tz = TZ;
  return {
    ...REPORT_FIXTURE,
    id: `rep-${weekStart}`,
    weekStart,
    fromAt: from.toZonedDateTime({ timeZone: tz }).epochMilliseconds,
    toAt: to.toZonedDateTime({ timeZone: tz }).epochMilliseconds,
    generatedAt: from.toZonedDateTime({ timeZone: tz }).epochMilliseconds + 8 * 3600_000 + 12 * 60_000,
    stale: weekStart === REPORT_FIXTURE.weekStart,
  };
}

/** Preflight response for fixture mode (current week leftovers). */
export function fixturePreflightFor(): PreflightResponse {
  return { tasks: PREFLIGHT_TASKS };
}
