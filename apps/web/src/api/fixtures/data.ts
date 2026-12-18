// Sample data for fixture mode. Reference: Wed 16 Dec 2026 15:12 Europe/Berlin,
// week Mon 14 – Sun 20 Dec 2026 (matches the sample dataset).
import { VERSION } from '@prime/contracts';
import type {
  CalendarResponse,
  InstanceDTO,
  MeResponse,
  NotificationDTO,
  ReportListItem,
  RoutineDTO,
  SpaceDTO,
  TaskDTO,
  UserSettings,
} from '@prime/contracts';

export const TZ = 'Europe/Berlin';

/** Epoch ms for a local wall-clock instant in the sample timezone. */
export function at(date: string, hhmm: string, tz: string = TZ): number {
  const [hh, mm] = hhmm.split(':').map(Number) as [number, number];
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Temporal.ZonedDateTime.from({ timeZone: tz, year: y, month: m, day: d, hour: hh, minute: mm })
    .epochMilliseconds;
}

/** "15:12" on Wed 16 Dec in the sample timezone — the example "now". */
export const NOW = at('2026-12-16', '15:12');

export const instance: InstanceDTO = {
  name: 'Prime @ home',
  registrationMode: 'invite',
  setupDone: true,
  version: VERSION,
  sourceUrl: 'https://github.com/example/dont-waste-your-prime',
  vapidPublicKey: null,
};

const baseTask = {
  notesMd: '',
  templateValues: {},
  estimateMin: 30,
  startAt: null,
  endAt: null,
  deadlineAt: null,
  deadlineAllDay: false,
  priority: 3,
  status: 'unscheduled',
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
  updatedAt: NOW,
};

function task(p: Partial<TaskDTO> & Pick<TaskDTO, 'id' | 'spaceId' | 'title'>): TaskDTO {
  return { ...baseTask, ...p } as TaskDTO;
}

const done = (startedAt: number, finishedAt: number, durationMin: number) => ({
  startedAt,
  finishedAt,
  durationMin,
  reflectionKind: null,
  reflectionReason: null,
  reflectionText: '',
  autoSkipped: false,
  logged: true,
});

export const tasks: TaskDTO[] = [
  // ---- Routine: Morning run (Fitness, fixed Mon/Wed/Fri 07:15–07:45) ----
  task({
    id: '00000000-0000-7000-0000-000000000201',
    spaceId: 'sp-fitness', title: 'Morning run', estimateMin: 30,
    routineId: 'rt-run', occurrenceDate: '2026-12-14',
    startAt: at('2026-12-14', '07:15'), endAt: at('2026-12-14', '07:45'),
    status: 'done',
    completion: done(at('2026-12-14', '07:20'), at('2026-12-14', '07:50'), 30),
  }),
  task({
    id: '00000000-0000-7000-0000-000000000101',
    spaceId: 'sp-fitness', title: 'Morning run', estimateMin: 30,
    routineId: 'rt-run', occurrenceDate: '2026-12-16',
    startAt: at('2026-12-16', '07:15'), endAt: at('2026-12-16', '07:45'),
    status: 'scheduled', missed: true, missedAt: at('2026-12-16', '08:15'),
    autoSkipAt: at('2026-12-16', '23:15'),
  }),
  task({
    id: '00000000-0000-7000-0000-000000000202',
    spaceId: 'sp-fitness', title: 'Morning run', estimateMin: 30,
    routineId: 'rt-run', occurrenceDate: '2026-12-18',
    startAt: at('2026-12-18', '07:15'), endAt: at('2026-12-18', '07:45'),
    status: 'scheduled',
  }),

  // ---- Routine: Math practice (Exam/Math, fixed) ----
  task({
    id: '00000000-0000-7000-0000-000000000102',
    spaceId: 'sp-exam', projectId: 'pr-math', title: 'Math practice', estimateMin: 60,
    routineId: 'rt-math', occurrenceDate: '2026-12-14',
    startAt: at('2026-12-14', '14:00'), endAt: at('2026-12-14', '15:00'),
    status: 'done',
    completion: done(at('2026-12-14', '14:00'), at('2026-12-14', '15:00'), 60),
  }),
  task({
    id: '00000000-0000-7000-0000-000000000103',
    spaceId: 'sp-exam', projectId: 'pr-math', title: 'Math practice', estimateMin: 60,
    routineId: 'rt-math', occurrenceDate: '2026-12-15',
    startAt: at('2026-12-15', '14:00'), endAt: at('2026-12-15', '15:00'),
    status: 'done',
    completion: done(at('2026-12-15', '14:00'), at('2026-12-15', '15:00'), 60),
  }),
  task({
    id: '00000000-0000-7000-0000-000000000104',
    spaceId: 'sp-exam', projectId: 'pr-math', title: 'Math practice', estimateMin: 60,
    routineId: 'rt-math', occurrenceDate: '2026-12-16',
    startAt: at('2026-12-16', '16:00'), endAt: at('2026-12-16', '17:00'),
    status: 'scheduled',
  }),
  task({
    id: '00000000-0000-7000-0000-000000000105',
    spaceId: 'sp-exam', projectId: 'pr-math', title: 'Math practice', estimateMin: 60,
    routineId: 'rt-math', occurrenceDate: '2026-12-16',
    startAt: at('2026-12-16', '22:00'), endAt: at('2026-12-16', '23:00'),
    status: 'scheduled', nightPlaced: true,
  }),

  // ---- Routine: Physics revision (Exam/Physics, flexible 3×/week) ----
  task({
    id: '00000000-0000-7000-0000-000000000109',
    spaceId: 'sp-exam', projectId: 'pr-physics', title: 'Physics revision', estimateMin: 90,
    routineId: 'rt-rev', periodKey: 'W:2026-12-14',
    startAt: at('2026-12-14', '09:00'), endAt: at('2026-12-14', '10:30'),
    status: 'done',
    completion: done(at('2026-12-14', '09:00'), at('2026-12-14', '10:30'), 90),
  }),
  task({
    id: '00000000-0000-7000-0000-000000000106',
    spaceId: 'sp-exam', projectId: 'pr-physics', title: 'Physics revision',
    estimateMin: 90, routineId: 'rt-rev', periodKey: 'W:2026-12-14',
    status: 'unscheduled',
  }),
  task({
    id: '00000000-0000-7000-0000-000000000107',
    spaceId: 'sp-exam', projectId: 'pr-physics', title: 'Physics revision',
    estimateMin: 90, routineId: 'rt-rev', periodKey: 'W:2026-12-14',
    status: 'unscheduled',
  }),

  // ---- Routine: Weekly review (Personal, fixed Sun 18:00–18:30) ----
  task({
    id: '00000000-0000-7000-0000-000000000108',
    spaceId: 'sp-personal', title: 'Weekly review', estimateMin: 30,
    routineId: 'rt-review', occurrenceDate: '2026-12-20',
    startAt: at('2026-12-20', '18:00'), endAt: at('2026-12-20', '18:30'),
    status: 'scheduled',
  }),

  // ---- Non-routine tasks ----
  task({
    id: '00000000-0000-7000-0000-000000000001',
    spaceId: 'sp-exam', projectId: 'pr-physics',
    title: 'Revise thermodynamics formulas',
    estimateMin: 60, startAt: at('2026-12-16', '14:30'), endAt: at('2026-12-16', '15:30'),
    status: 'in_progress', priority: 2, timerRunning: true,
  }),
  task({
    id: '00000000-0000-7000-0000-000000000002',
    spaceId: 'sp-exam', projectId: 'pr-chem',
    title: 'Read organic chem notes',
    estimateMin: 60, startAt: at('2026-12-16', '10:00'), endAt: at('2026-12-16', '11:00'),
    status: 'done', priority: 3,
    completion: {
      startedAt: at('2026-12-16', '10:05'), finishedAt: at('2026-12-16', '11:20'),
      durationMin: 75, reflectionKind: 'late', reflectionReason: 'underestimated',
      reflectionText: '', autoSkipped: false, logged: true,
    },
  }),
  task({
    id: '00000000-0000-7000-0000-000000000003',
    spaceId: 'sp-exam', projectId: 'pr-physics',
    title: 'Physics HW — Ch. 7 problems',
    estimateMin: 120, priority: 1,
    deadlineAt: at('2026-12-18', '23:59'), deadlineAllDay: true,
    status: 'unscheduled',
  }),
  task({
    id: '00000000-0000-7000-0000-000000000004',
    spaceId: 'sp-personal',
    title: 'Renew passport',
    estimateMin: 30, priority: 2,
    deadlineAt: at('2026-12-22', '23:59'), deadlineAllDay: true,
    status: 'unscheduled',
  }),
  task({
    id: '00000000-0000-7000-0000-000000000005',
    spaceId: 'sp-fitness',
    title: 'Buy running shoes',
    estimateMin: 45, priority: 4,
    status: 'unscheduled',
  }),
  task({
    id: '00000000-0000-7000-0000-000000000006',
    spaceId: 'sp-personal',
    title: 'Call bank about card',
    estimateMin: 15, priority: 3,
    startAt: at('2026-12-15', '11:00'), endAt: at('2026-12-15', '11:15'),
    status: 'scheduled', missed: true, missedAt: at('2026-12-15', '11:45'),
  }),
  task({
    id: '00000000-0000-7000-0000-000000000007',
    spaceId: 'sp-exam',
    title: 'Submit scholarship form',
    estimateMin: 30, priority: 1,
    deadlineAt: at('2026-12-15', '23:59'), deadlineAllDay: true,
    status: 'unscheduled', missed: true, missedAt: at('2026-12-15', '23:59'),
  }),
  task({
    id: '00000000-0000-7000-0000-000000000008',
    spaceId: 'sp-personal',
    title: 'Grocery run',
    estimateMin: 45, priority: 3,
    startAt: at('2026-12-16', '18:30'), endAt: at('2026-12-16', '19:15'),
    status: 'scheduled',
  }),
  task({
    id: '00000000-0000-7000-0000-000000000009',
    spaceId: 'sp-fitness',
    title: 'Gym — legs',
    estimateMin: 60, priority: 3,
    startAt: at('2026-12-17', '18:00'), endAt: at('2026-12-17', '19:00'),
    status: 'scheduled',
  }),
  task({
    id: '00000000-0000-7000-0000-000000000010',
    spaceId: 'sp-exam',
    title: 'Mock test #4',
    estimateMin: 180, priority: 1,
    startAt: at('2026-12-19', '09:00'), endAt: at('2026-12-19', '12:00'),
    status: 'scheduled',
  }),
  task({
    id: '00000000-0000-7000-0000-000000000011',
    spaceId: 'sp-exam',
    title: 'Email professor re: syllabus',
    estimateMin: 30, priority: 2,
    startAt: at('2026-12-14', '11:00'), endAt: at('2026-12-14', '11:30'),
    status: 'skipped',
    completion: {
      startedAt: null, finishedAt: null, durationMin: 0,
      reflectionKind: null, reflectionReason: 'deprioritized',
      reflectionText: '', autoSkipped: false, logged: false,
    },
  }),
  task({
    id: '00000000-0000-7000-0000-000000000012',
    spaceId: 'sp-exam', projectId: 'pr-math',
    title: 'Integration by parts drills',
    estimateMin: 90, priority: 2,
    startAt: at('2026-12-17', '09:00'), endAt: at('2026-12-17', '10:30'),
    status: 'scheduled',
  }),
];

const C = (c: string) => c as SpaceDTO['color'];

export const spaces: SpaceDTO[] = [
  {
    id: 'sp-exam', kind: 'goal', name: 'Competitive Exam', color: C('indigo'), icon: 'target',
    visible: true, archivedAt: null, sortOrder: 0, weeklyTargetMin: 20 * 60,
    defaultReminders: [], icsToken: 'exam-ics-token', projects: [
      {
        id: 'pr-math', spaceId: 'sp-exam', name: 'Math', color: C('orange'), visible: true,
        archivedAt: null, sortOrder: 0, weeklyTargetMin: null, defaultReminders: [],
        createdAt: NOW, updatedAt: NOW, version: 1,
      },
      {
        id: 'pr-physics', spaceId: 'sp-exam', name: 'Physics', color: C('teal'), visible: true,
        archivedAt: null, sortOrder: 1, weeklyTargetMin: null, defaultReminders: [],
        createdAt: NOW, updatedAt: NOW, version: 1,
      },
      {
        id: 'pr-chem', spaceId: 'sp-exam', name: 'Chemistry', color: C('pink'), visible: true,
        archivedAt: null, sortOrder: 2, weeklyTargetMin: null, defaultReminders: [],
        createdAt: NOW, updatedAt: NOW, version: 1,
      },
    ],
    createdAt: NOW, updatedAt: NOW, version: 1,
  },
  {
    id: 'sp-fitness', kind: 'goal', name: 'Fitness', color: C('green'), icon: 'dumbbell',
    visible: true, archivedAt: null, sortOrder: 1, weeklyTargetMin: 4 * 60,
    defaultReminders: [], icsToken: null, projects: [],
    createdAt: NOW, updatedAt: NOW, version: 1,
  },
  {
    id: 'sp-personal', kind: 'calendar', name: 'Personal', color: C('blue'), icon: 'home',
    visible: true, archivedAt: null, sortOrder: 2, weeklyTargetMin: null,
    defaultReminders: [], icsToken: null, projects: [],
    createdAt: NOW, updatedAt: NOW, version: 1,
  },
  {
    id: 'sp-birthdays', kind: 'calendar', name: 'Birthdays', color: C('red'), icon: 'cake',
    visible: true, archivedAt: null, sortOrder: 3, weeklyTargetMin: null,
    defaultReminders: [], icsToken: null, projects: [],
    createdAt: NOW, updatedAt: NOW, version: 1,
  },
  {
    id: 'sp-holidays', kind: 'calendar', name: 'Holidays', color: C('amber'), icon: 'flag',
    visible: false, archivedAt: null, sortOrder: 4, weeklyTargetMin: null,
    defaultReminders: [], icsToken: null, projects: [],
    createdAt: NOW, updatedAt: NOW, version: 1,
  },
];

export const routines: RoutineDTO[] = [
  {
    id: 'rt-run', spaceId: 'sp-fitness', projectId: null, title: 'Morning run',
    mode: 'fixed', schedule: [], estimateMin: 30, priority: 3,
    remindersMode: 'inherit', reminders: [], noteTemplate: [], defaultNotesMd: '',
    archivedAt: null, createdAt: NOW, updatedAt: NOW, version: 1,
  },
  {
    id: 'rt-math', spaceId: 'sp-exam', projectId: 'pr-math', title: 'Math practice',
    mode: 'fixed', schedule: [], estimateMin: 60, priority: 3,
    remindersMode: 'inherit', reminders: [], noteTemplate: [], defaultNotesMd: '',
    archivedAt: null, createdAt: NOW, updatedAt: NOW, version: 1,
  },
  {
    id: 'rt-rev', spaceId: 'sp-exam', projectId: 'pr-physics', title: 'Physics revision',
    mode: 'flexible', schedule: [], estimateMin: 90, priority: 3,
    remindersMode: 'inherit', reminders: [], noteTemplate: [], defaultNotesMd: '',
    archivedAt: null, createdAt: NOW, updatedAt: NOW, version: 1,
  },
  {
    id: 'rt-review', spaceId: 'sp-personal', projectId: null, title: 'Weekly review',
    mode: 'fixed', schedule: [], estimateMin: 30, priority: 3,
    remindersMode: 'inherit', reminders: [], noteTemplate: [], defaultNotesMd: '',
    archivedAt: null, createdAt: NOW, updatedAt: NOW, version: 1,
  },
];

export const eventInstances: CalendarResponse['eventInstances'] = [
  {
    key: 'ev-coach@2026-12-15', eventId: 'ev-coach', spaceId: 'sp-exam', projectId: null,
    title: 'Coaching class', notesMd: '', allDay: false, floating: false, busy: true,
    startAt: at('2026-12-15', '17:00'), endAt: at('2026-12-15', '19:00'),
    startDate: null, endDate: null, recurring: true, sinceLabel: null,
    remindersMode: 'inherit', reminders: [], version: 1,
  },
  {
    key: 'ev-lunch', eventId: 'ev-lunch', spaceId: 'sp-personal', projectId: null,
    title: 'Lunch with Priya', notesMd: '', allDay: false, floating: false, busy: true,
    startAt: at('2026-12-16', '13:00'), endAt: at('2026-12-16', '14:00'),
    startDate: null, endDate: null, recurring: false, sinceLabel: null,
    remindersMode: 'inherit', reminders: [], version: 1,
  },
  {
    key: 'ev-coach@2026-12-17', eventId: 'ev-coach', spaceId: 'sp-exam', projectId: null,
    title: 'Coaching class', notesMd: '', allDay: false, floating: false, busy: true,
    startAt: at('2026-12-17', '17:00'), endAt: at('2026-12-17', '19:00'),
    startDate: null, endDate: null, recurring: true, sinceLabel: null,
    remindersMode: 'inherit', reminders: [], version: 1,
  },
  {
    key: 'ev-dentist', eventId: 'ev-dentist', spaceId: 'sp-personal', projectId: null,
    title: 'Dentist', notesMd: '', allDay: false, floating: false, busy: true,
    startAt: at('2026-12-17', '11:30'), endAt: at('2026-12-17', '12:15'),
    startDate: null, endDate: null, recurring: false, sinceLabel: null,
    remindersMode: 'inherit', reminders: [], version: 1,
  },
  {
    key: 'ev-birthday', eventId: 'ev-birthday', spaceId: 'sp-birthdays', projectId: null,
    title: 'Alex', notesMd: '', allDay: true, floating: true, busy: false,
    startAt: at('2026-12-18', '00:00'), endAt: at('2026-12-18', '00:00'),
    startDate: '2026-12-18', endDate: '2026-12-18', recurring: false,
    sinceLabel: 'Alex turns 30', remindersMode: 'inherit', reminders: [], version: 1,
  },
];

export const blocks: CalendarResponse['blocks'] = [
  { blockId: 'bk-lunch', kind: 'learned', name: 'Lunch?', startAt: at('2026-12-16', '12:00'), endAt: at('2026-12-16', '13:00'), confidence: 0.82 },
  { blockId: 'bk-commute', kind: 'explicit', name: 'Commute', startAt: at('2026-12-15', '16:15'), endAt: at('2026-12-15', '17:00'), confidence: null },
  { blockId: 'bk-commute-2', kind: 'explicit', name: 'Commute', startAt: at('2026-12-17', '16:15'), endAt: at('2026-12-17', '17:00'), confidence: null },
];

export const timeEntries: CalendarResponse['timeEntries'] = [
  {
    id: 'te-1', taskId: '00000000-0000-7000-0000-000000000001',
    startAt: at('2026-12-16', '14:31'), endAt: null, source: 'timer',
    createdAt: NOW, updatedAt: NOW, version: 1,
  },
];

/** Calendar response for the given [from,to] local-date range (inclusive). */
export function calendarFor(from: string, to: string): CalendarResponse {
  const inRange = (t: number | null) =>
    t != null && t >= at(from, '00:00') && t <= at(to, '23:59');
  return {
    tasks: tasks.filter((t) => inRange(t.startAt) || inRange(t.deadlineAt)),
    eventInstances: eventInstances.filter((e) => inRange(e.startAt)),
    blocks,
    timeEntries,
  };
}

export const settings: UserSettings = {
  timezone: TZ,
  hour12: false,
  weekStart: 1,
  resolvedLocale: { hour12: false, weekStart: 1 },
  theme: 'system',
  dayBoundaries: {
    perWeekday: false,
    default: { start: '07:00', end: '00:00' },
    days: {
      1: { start: '07:00', end: '00:00' },
      2: { start: '07:00', end: '00:00' },
      3: { start: '07:00', end: '00:00' },
      4: { start: '07:00', end: '00:00' },
      5: { start: '07:00', end: '00:00' },
      6: { start: '07:00', end: '00:00' },
      7: { start: '07:00', end: '00:00' },
    },
  },
  nightRender: 'collapsed',
  granularityMin: 15,
  defaultViewDesktop: 'week',
  defaultViewMobile: 'day',
  upcomingDays: 7,
  showWeekNumbers: false,
  defaultEstimateMin: 60,
  defaultPriority: 3,
  bufferMin: 10,
  missedGraceMin: 30,
  latePrefillMin: 360,
  autoSkipAfterMin: 1440,
  reflectionThreshold: 0.25,
  hiddenAsBusy: true,
  learnFromHistory: true,
  learnFromRejections: true,
  learnMinWindowMin: 30,
  learnHits: 3,
  learnWeeks: 4,
  breakOverlay: false,
  defaultReminders: [],
  quietNight: true,
  onboardingDone: true,
  lastUsedSpaceId: 'sp-exam',
  icsAllToken: null,
  sidebarCollapsed: false,
  monthShowRoutines: true,
  avatarColor: 'indigo',
};

export const me: MeResponse = {
  user: {
    id: 'usr-maya',
    email: 'maya@example.com',
    name: 'Maya Chen',
    role: 'user',
    status: 'active',
    avatarColor: 'indigo',
    createdAt: NOW,
    lastActiveAt: NOW,
  },
  settings,
};

export const notifications: NotificationDTO[] = [
  {
    id: 'nt-1', kind: 'reminder', title: 'Math practice starts in 1h',
    body: 'Math practice · 16:00–17:00', itemKind: 'task', itemId: '00000000-0000-7000-0000-000000000104',
    occurrenceKey: '2026-12-16', createdAt: NOW - 30 * 60_000, readAt: null,
  },
  {
    id: 'nt-2', kind: 'system', title: 'Morning run is missed',
    body: 'Auto-skips in 16h', itemKind: 'task', itemId: '00000000-0000-7000-0000-000000000101',
    occurrenceKey: null, createdAt: NOW - 60 * 60_000, readAt: null,
  },
];

export const timerState = {
  task: tasks.find((t) => t.id === '00000000-0000-7000-0000-000000000001') ?? null,
  entry: timeEntries[0] ?? null,
};

/** 5 weeks of report history (oldest first) matching the sample numbers. */
export const reportList: ReportListItem[] = [
  {
    weekStart: '2026-11-09',
    completionTime: 0.74,
    completionCount: 0.69,
    plannedMin: 1260,
    actualMin: 940,
    stale: false,
    partial: false,
    generatedAt: at('2026-11-16', '09:00'),
  },
  {
    weekStart: '2026-11-16',
    completionTime: 0.7,
    completionCount: 0.66,
    plannedMin: 1200,
    actualMin: 840,
    stale: false,
    partial: false,
    generatedAt: at('2026-11-23', '09:00'),
  },
  {
    weekStart: '2026-11-23',
    completionTime: 0.82,
    completionCount: 0.76,
    plannedMin: 1380,
    actualMin: 1130,
    stale: false,
    partial: false,
    generatedAt: at('2026-11-30', '09:00'),
  },
  {
    weekStart: '2026-11-30',
    completionTime: 0.64,
    completionCount: 0.6,
    plannedMin: 1200,
    actualMin: 800,
    stale: false,
    partial: false,
    generatedAt: at('2026-12-07', '09:00'),
  },
  {
    weekStart: '2026-12-07',
    completionTime: 0.78,
    completionCount: 0.71,
    plannedMin: 1320,
    actualMin: 1180,
    stale: true,
    partial: false,
    generatedAt: at('2026-12-14', '09:00'),
  },
];

export const adminUsers = [
  {
    id: 'usr-maya',
    email: 'maya@example.com',
    name: 'Maya Chen',
    role: 'user',
    status: 'active',
    avatarColor: 'indigo',
    createdAt: NOW,
    lastActiveAt: NOW,
    deletionRequestedAt: null,
  },
  {
    id: 'usr-sam',
    email: 'sam@example.com',
    name: 'Sam Ortiz',
    role: 'admin',
    status: 'active',
    avatarColor: 'teal',
    createdAt: NOW - 90 * 86_400_000,
    lastActiveAt: NOW,
    deletionRequestedAt: null,
  },
];

export const invites = [
  {
    id: 'inv-1',
    url: 'http://localhost:5173/invite/inv-token-1',
    createdAt: NOW - 2 * 86_400_000,
    expiresAt: NOW + 5 * 86_400_000,
    usedAt: null,
    revokedAt: null,
    usedBy: null,
  },
];

export const adminInstance = {
  dbBackend: 'sqlite',
  dbLocation: '/data/prime.db',
  version: VERSION,
  name: 'Prime @ home',
  registrationMode: 'invite',
};