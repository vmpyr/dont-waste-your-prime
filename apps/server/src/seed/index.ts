import type {
  FlexibleRule,
  LocalDate,
  RecurrenceRule,
  UserSettings,
  WeeklyReportData,
} from '@prime/contracts';
import { DEFAULT_SETTINGS, newId } from '@prime/contracts';
import { toInstant } from '@prime/core';
import type { Deps } from '../services/context.ts';
import { makeServiceCtx } from '../services/context.ts';
import { hashPassword } from '../services/auth/authService.ts';
import { repos, systemRepos } from '../repos/index.ts';
import type { EventInsert } from '../repos/events.ts';
import type { TaskInsert } from '../repos/tasks.ts';
import { generateReport } from '../services/reports/reportService.ts';

const TZ = 'Europe/Berlin';
const PASS = 'prime-sample-pass';
const EMAIL_MAYA = 'maya@example.com';
const EMAIL_SAM = 'sam@example.com';

const at = (date: string, time: string): number => toInstant(date, time, TZ);

const DAY_NAME = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const mathTitle = (d: string): string =>
  `Math practice ${DAY_NAME[Temporal.PlainDate.from(d).dayOfWeek - 1]}`;

/** Maya's settings: Europe/Berlin, 24h, week starts Monday, 07:00→00:00 day zone. */
function mayaSettings(): UserSettings {
  return {
    ...DEFAULT_SETTINGS,
    timezone: TZ,
    hour12: false,
    weekStart: 1,
    resolvedLocale: { hour12: false, weekStart: 1 },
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
    onboardingDone: true,
  };
}

function weeklyRule(
  slotsByWeekday: Record<number, Array<[string, string]>>,
  startsOn: LocalDate,
): RecurrenceRule {
  const rows = Object.entries(slotsByWeekday).map(([wd, slots]) => ({
    weekdays: [Number(wd) as 1 | 2 | 3 | 4 | 5 | 6 | 7],
    slots: slots.map(([start, end]) => ({ start, end })),
  }));
  return {
    preset: 'weekly',
    freq: 'weekly',
    interval: 1,
    rows,
    startsOn,
    ends: { type: 'never' },
    exceptions: [],
  };
}

function flexibleRule(startsOn: LocalDate): FlexibleRule {
  return {
    count: 3,
    period: 'week',
    durationMin: 90,
    windows: [{ weekdays: [1, 2, 3, 4, 5], start: '09:00', end: '12:00' }],
    minGapDays: 1,
    startsOn,
    ends: { type: 'never' },
  };
}

function blankReport(): WeeklyReportData {
  return {
    headline: {
      completionTime: 0,
      completionCount: 0,
      plannedMin: 0,
      actualMin: 0,
      deltaPts: null,
      counts: { done: 0, skipped: 0, notNeeded: 0, missed: 0 },
    },
    bySpace: [],
    estimation: { buckets: [], topUnder: [], topOver: [] },
    reflections: { early: {}, late: {}, skipped: {} },
    routines: [],
    templates: [],
    heatmap: new Array<number>(168).fill(0),
    missedList: [],
    rescheduledCount: 0,
    insights: [],
  };
}

function pastReport(
  completionTime: number,
  completionCount: number,
  deltaPts: number | null,
  routines: WeeklyReportData['routines'] = [],
): WeeklyReportData {
  const r = blankReport();
  r.headline = {
    completionTime,
    completionCount,
    plannedMin: 800,
    actualMin: 560,
    deltaPts,
    counts: { done: 8, skipped: 1, notNeeded: 1, missed: 3 },
  };
  r.routines = routines;
  return r;
}

/**
 * `prime dev seed --sample` — demo dataset for maya@example.com (all the demo
 * data) + sam@example.com (admin, minimal). Deterministic: the frozen `now`
 * (PRIME_TEST_NOW / --now) drives report timestamps and partial weeks. Fails
 * clearly when either user already exists.
 */
export async function runSampleSeed(deps: Deps, opts: { now?: string }): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('dev seed is only available outside production');
  }
  const now = opts.now != null ? Date.parse(opts.now) : deps.clock.now();
  if (!Number.isFinite(now)) throw new Error(`Invalid --now value: ${opts.now}`);
  const clock = { now: (): number => now as number };

  const sys = systemRepos(deps.db);
  if (await sys.users.findByEmail(EMAIL_MAYA)) {
    throw new Error(
      `Sample data already present (${EMAIL_MAYA} exists). Delete the DB or remove the user first.`,
    );
  }
  if (await sys.users.findByEmail(EMAIL_SAM)) {
    throw new Error(
      `Sample data already present (${EMAIL_SAM} exists). Delete the DB or remove the user first.`,
    );
  }

  const passwordHash = await hashPassword(PASS);
  const maya = await sys.users.insert({
    email: EMAIL_MAYA,
    name: 'Maya Chen',
    passwordHash,
    avatarColor: 'indigo',
  });
  const sam = await sys.users.insert({
    email: EMAIL_SAM,
    name: 'Sam Ortiz',
    passwordHash,
    role: 'admin',
    avatarColor: 'teal',
  });

  const mayaId = maya.id;
  const samId = sam.id;

  await deps.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: mayaId });
    await r.settings.update(mayaSettings());
    await seedMayaData(r, now);
  });

  // Current week is generated as partial. Dec 7–13 stays stored stale (78/71)
  // until the demo regenerates it.
  const mayaCtx = { ...makeServiceCtx(deps, mayaId), clock };
  await generateReport(mayaCtx, '2026-12-14');

  await repos({ db: deps.db, userId: samId }).settings.update(DEFAULT_SETTINGS);

  // Mark the instance as set up so the web app skips the /setup first-run flow.
  await sys.instanceKv.set('setup_done', '1');
  await sys.instanceKv.set('instance_name', 'Prime @ home');
  await sys.instanceKv.set('registration_mode', 'invite');
}

/** All of Maya's spaces/projects/routines/tasks/events/blocks + past reports. */
async function seedMayaData(r: ReturnType<typeof repos>, now: number): Promise<void> {
  // ---- spaces & projects ----
  const exam = await r.spaces.insert({
    kind: 'goal',
    name: 'Competitive Exam',
    color: 'indigo',
    icon: 'target',
    sortOrder: 0,
    weeklyTargetMin: 1200,
  });
  const fitness = await r.spaces.insert({
    kind: 'goal',
    name: 'Fitness',
    color: 'green',
    icon: 'dumbbell',
    sortOrder: 1,
    weeklyTargetMin: 240,
  });
  const personal = await r.spaces.insert({
    kind: 'calendar',
    name: 'Personal',
    color: 'blue',
    icon: 'home',
    sortOrder: 2,
  });
  const birthdays = await r.spaces.insert({
    kind: 'calendar',
    name: 'Birthdays',
    color: 'red',
    icon: 'cake',
    sortOrder: 3,
    defaultReminders: [
      { id: newId(), anchor: 'start', offsetMin: 1440, channels: 'all', allowAtNight: false },
      { id: newId(), anchor: 'start', offsetMin: 60, channels: 'all', allowAtNight: false },
    ],
  });
  const holidays = await r.spaces.insert({
    kind: 'calendar',
    name: 'Holidays',
    color: 'amber',
    icon: 'flag',
    visible: false,
    sortOrder: 4,
  });

  const math = await r.spaces
    .projects()
    .insert({ spaceId: exam.id, name: 'Math', color: 'orange', sortOrder: 0 });
  const physics = await r.spaces
    .projects()
    .insert({ spaceId: exam.id, name: 'Physics', color: 'teal', sortOrder: 1 });
  const chemistry = await r.spaces
    .projects()
    .insert({ spaceId: exam.id, name: 'Chemistry', color: 'pink', sortOrder: 2 });

  // ---- routines ----
  const morningRun = await r.routines.insert({
    spaceId: fitness.id,
    title: 'Morning run',
    mode: 'fixed',
    schedule: [
      {
        effectiveFrom: '2026-11-01',
        mode: 'fixed',
        rule: weeklyRule(
          { 1: [['07:15', '07:45']], 3: [['07:15', '07:45']], 5: [['07:15', '07:45']] },
          '2026-11-01',
        ),
      },
    ],
    estimateMin: 30,
  });
  const mathPractice = await r.routines.insert({
    spaceId: exam.id,
    projectId: math.id,
    title: 'Math practice',
    mode: 'fixed',
    schedule: [
      {
        effectiveFrom: '2026-11-16',
        mode: 'fixed',
        rule: weeklyRule(
          {
            1: [['14:00', '15:00']],
            2: [['14:00', '15:00']],
            3: [
              ['16:00', '17:00'],
              ['22:00', '23:00'],
            ],
          },
          '2026-11-16',
        ),
      },
    ],
    noteTemplate: [
      { id: 'ch', label: 'Chapter', type: 'text' },
      { id: 'pb', label: 'Problems solved', type: 'number' },
      { id: 'df', label: 'Difficulty', type: 'rating' },
    ],
  });
  const physicsRevision = await r.routines.insert({
    spaceId: exam.id,
    projectId: physics.id,
    title: 'Physics revision',
    mode: 'flexible',
    schedule: [{ effectiveFrom: '2026-11-16', mode: 'flexible', rule: flexibleRule('2026-11-16') }],
    estimateMin: 90,
    noteTemplate: [{ id: 'tp', label: 'Topic', type: 'text' }],
  });
  const weeklyReview = await r.routines.insert({
    spaceId: personal.id,
    title: 'Weekly review',
    mode: 'fixed',
    schedule: [
      {
        effectiveFrom: '2026-11-01',
        mode: 'fixed',
        rule: weeklyRule({ 7: [['18:00', '18:30']] }, '2026-11-01'),
      },
    ],
    estimateMin: 30,
  });

  const insertTask = (t: TaskInsert): Promise<{ id: string }> => r.tasks.insert(t);

  // ---- routine occurrence history (fixed) + golden week (Dec 7–13) ----
  // Morning run: Mon/Wed/Fri from Nov 23; Dec 16 (Wed) is missed (scheduled).
  const runDays: Array<[string, string]> = [];
  for (const d of [
    '2026-11-23',
    '2026-11-25',
    '2026-11-27',
    '2026-11-30',
    '2026-12-02',
    '2026-12-04',
    '2026-12-07',
    '2026-12-09',
    '2026-12-11',
    '2026-12-14',
  ]) {
    runDays.push([d, 'done']);
  }
  runDays.push(['2026-12-16', 'scheduled'], ['2026-12-18', 'scheduled']);
  for (const [d, status] of runDays) {
    await insertTask({
      spaceId: fitness.id,
      title: 'Morning run',
      estimateMin: 30,
      startAt: at(d, '07:15'),
      endAt: at(d, '07:45'),
      routineId: morningRun.id,
      occurrenceDate: d,
      occurrenceSlot: 0,
      status: status as 'done' | 'scheduled',
      ...(status === 'done' ? { finishedAt: at(d, '07:45'), actualDurationMin: 30 } : {}),
    });
  }

  // Math practice history + golden week occurrences (matches core golden fixture).
  const mathHist: Array<[string, 'done' | 'scheduled', string]> = [
    ['2026-11-23', 'done', '14:00'],
    ['2026-11-24', 'done', '14:00'],
    ['2026-11-25', 'done', '14:00'],
    ['2026-11-26', 'done', '14:00'],
    ['2026-11-27', 'done', '14:00'],
    ['2026-11-30', 'done', '14:00'],
    ['2026-12-07', 'done', '14:00'],
    ['2026-12-08', 'done', '14:00'],
    ['2026-12-09', 'scheduled', '16:00'],
    ['2026-12-09', 'done', '22:00'],
  ];
  for (const [d, status, time] of mathHist) {
    const tvals =
      d === '2026-12-07'
        ? { ch: '4.2', pb: 12, df: 4 }
        : d === '2026-12-08'
          ? { ch: '4.2', pb: 15, df: 3 }
          : {};
    await insertTask({
      spaceId: exam.id,
      projectId: math.id,
      title: mathTitle(d),
      estimateMin: 60,
      startAt: at(d, time),
      endAt: at(d, time) + 3600000,
      routineId: mathPractice.id,
      occurrenceDate: d,
      occurrenceSlot: d === '2026-12-09' && time === '22:00' ? 1 : 0,
      status,
      templateValues: tvals,
      ...(status === 'done'
        ? {
            finishedAt: at(d, time) + 3600000,
            actualDurationMin: status === 'done' && d === '2026-12-08' ? 45 : 60,
          }
        : {}),
    });
  }

  // Physics revision placed history (golden) + unplaced leftovers.
  const physPlaced: Array<[string, 'done' | 'scheduled']> = [
    ['2026-11-25', 'done'],
    ['2026-11-27', 'done'],
    ['2026-11-30', 'done'],
    ['2026-12-07', 'done'],
    ['2026-12-09', 'scheduled'],
    ['2026-12-11', 'scheduled'],
  ];
  for (const [d, status] of physPlaced) {
    await insertTask({
      spaceId: exam.id,
      projectId: physics.id,
      title: 'Physics revision',
      estimateMin: 90,
      startAt: at(d, '09:00'),
      endAt: at(d, '10:30'),
      routineId: physicsRevision.id,
      occurrenceDate: d,
      occurrenceSlot: 0,
      status,
      ...(status === 'done' ? { finishedAt: at(d, '10:30'), actualDurationMin: 90 } : {}),
    });
  }
  // Unplaced flexible leftovers: golden week + current week (2 left per DESIGN).
  await insertTask({
    spaceId: exam.id,
    projectId: physics.id,
    title: 'Physics revision',
    estimateMin: 90,
    routineId: physicsRevision.id,
    periodKey: 'W:2026-12-07',
    status: 'scheduled',
  });
  for (const slot of [0, 1]) {
    await insertTask({
      spaceId: exam.id,
      projectId: physics.id,
      title: 'Physics revision',
      estimateMin: 90,
      routineId: physicsRevision.id,
      periodKey: 'W:2026-12-14',
      occurrenceSlot: slot,
      status: 'scheduled',
    });
  }
  // Current-week placed physics revision (Mon done).
  await insertTask({
    spaceId: exam.id,
    projectId: physics.id,
    title: 'Physics revision',
    estimateMin: 90,
    startAt: at('2026-12-14', '09:00'),
    endAt: at('2026-12-14', '10:30'),
    routineId: physicsRevision.id,
    occurrenceDate: '2026-12-14',
    occurrenceSlot: 0,
    status: 'done',
    finishedAt: at('2026-12-14', '10:30'),
    actualDurationMin: 90,
  });

  // Weekly review: past Sundays done, next Sunday scheduled.
  for (const [d, status] of [
    ['2026-11-29', 'done'],
    ['2026-12-06', 'done'],
    ['2026-12-13', 'done'],
    ['2026-12-20', 'scheduled'],
  ] as Array<[string, 'done' | 'scheduled']>) {
    await insertTask({
      spaceId: personal.id,
      title: 'Weekly review',
      estimateMin: 30,
      startAt: at(d, '18:00'),
      endAt: at(d, '18:30'),
      routineId: weeklyReview.id,
      occurrenceDate: d,
      occurrenceSlot: 0,
      status,
      ...(status === 'done' ? { finishedAt: at(d, '18:30'), actualDurationMin: 30 } : {}),
    });
  }

  // ---- golden week (Dec 7–13) standalone tasks — matches core golden fixture ----
  await insertTask({
    spaceId: exam.id,
    projectId: chemistry.id,
    title: 'Read organic chem notes',
    estimateMin: 60,
    startAt: at('2026-12-07', '10:00'),
    endAt: at('2026-12-07', '11:00'),
    status: 'done',
    finishedAt: at('2026-12-07', '11:20'),
    actualDurationMin: 75,
    reflectionReason: 'underestimated',
  });
  await insertTask({
    spaceId: exam.id,
    projectId: physics.id,
    title: 'Physics quick',
    estimateMin: 60,
    startAt: at('2026-12-08', '09:00'),
    endAt: at('2026-12-08', '10:00'),
    status: 'done',
    finishedAt: at('2026-12-08', '10:00'),
    actualDurationMin: 25,
  });
  await insertTask({
    spaceId: exam.id,
    projectId: chemistry.id,
    title: 'Chemistry drill',
    estimateMin: 60,
    startAt: at('2026-12-09', '11:00'),
    endAt: at('2026-12-09', '12:00'),
    status: 'done',
    finishedAt: at('2026-12-09', '12:00'),
    actualDurationMin: 130,
  });
  await insertTask({
    spaceId: fitness.id,
    title: 'Gym legs',
    estimateMin: 60,
    startAt: at('2026-12-10', '18:00'),
    endAt: at('2026-12-10', '19:00'),
    status: 'done',
    finishedAt: at('2026-12-10', '19:00'),
    actualDurationMin: 60,
  });
  await insertTask({
    spaceId: personal.id,
    title: 'Grocery run',
    estimateMin: 45,
    startAt: at('2026-12-11', '18:30'),
    endAt: at('2026-12-11', '19:15'),
    status: 'done',
    finishedAt: at('2026-12-11', '19:15'),
    actualDurationMin: 50,
  });
  await insertTask({
    spaceId: exam.id,
    title: 'Mock test',
    estimateMin: 180,
    startAt: at('2026-12-12', '09:00'),
    endAt: at('2026-12-12', '12:00'),
    status: 'done',
    finishedAt: at('2026-12-12', '12:00'),
    actualDurationMin: 180,
  });
  await insertTask({
    spaceId: exam.id,
    title: 'Email professor',
    estimateMin: 30,
    startAt: at('2026-12-07', '11:00'),
    endAt: at('2026-12-07', '11:30'),
    status: 'skipped',
    reflectionReason: 'deprioritized',
  });
  await insertTask({
    spaceId: personal.id,
    title: 'Cancel subscription',
    estimateMin: 30,
    startAt: at('2026-12-09', '09:00'),
    endAt: at('2026-12-09', '09:30'),
    status: 'skipped',
    reflectionReason: 'not_needed',
  });
  await insertTask({
    spaceId: personal.id,
    title: 'Call bank',
    estimateMin: 30,
    startAt: at('2026-12-09', '11:00'),
    endAt: at('2026-12-09', '11:30'),
    status: 'scheduled',
  });
  await insertTask({
    spaceId: exam.id,
    title: 'Submit scholarship',
    estimateMin: 30,
    deadlineAt: at('2026-12-08', '23:59'),
    status: 'unscheduled',
  });

  // ---- current week (Dec 14–20) tasks ----
  await insertTask({
    spaceId: exam.id,
    projectId: physics.id,
    title: 'Revise thermodynamics formulas',
    estimateMin: 60,
    startAt: at('2026-12-16', '14:30'),
    endAt: at('2026-12-16', '15:30'),
    status: 'in_progress',
    actualStartAt: at('2026-12-16', '14:31'),
  });
  await insertTask({
    spaceId: exam.id,
    projectId: chemistry.id,
    title: 'Read organic chem notes',
    estimateMin: 60,
    startAt: at('2026-12-16', '10:00'),
    endAt: at('2026-12-16', '11:00'),
    status: 'done',
    actualStartAt: at('2026-12-16', '10:05'),
    finishedAt: at('2026-12-16', '11:20'),
    actualDurationMin: 75,
    reflectionReason: 'underestimated',
  });
  await insertTask({
    spaceId: exam.id,
    projectId: physics.id,
    title: 'Physics HW — Ch. 7 problems',
    estimateMin: 120,
    priority: 1,
    deadlineAt: at('2026-12-18', '23:59'),
    status: 'unscheduled',
  });
  await insertTask({
    spaceId: personal.id,
    title: 'Renew passport',
    estimateMin: 30,
    priority: 2,
    deadlineAt: at('2026-12-22', '23:59'),
    status: 'unscheduled',
  });
  await insertTask({
    spaceId: fitness.id,
    title: 'Buy running shoes',
    estimateMin: 45,
    priority: 4,
    status: 'unscheduled',
  });
  await insertTask({
    spaceId: personal.id,
    title: 'Call bank about card',
    estimateMin: 15,
    priority: 3,
    startAt: at('2026-12-15', '11:00'),
    endAt: at('2026-12-15', '11:15'),
    status: 'scheduled',
  });
  await insertTask({
    spaceId: exam.id,
    title: 'Submit scholarship form',
    estimateMin: 30,
    priority: 1,
    deadlineAt: at('2026-12-15', '23:59'),
    status: 'unscheduled',
  });
  await insertTask({
    spaceId: personal.id,
    title: 'Grocery run',
    estimateMin: 45,
    startAt: at('2026-12-16', '18:30'),
    endAt: at('2026-12-16', '19:15'),
    status: 'scheduled',
  });
  await insertTask({
    spaceId: fitness.id,
    title: 'Gym — legs',
    estimateMin: 60,
    startAt: at('2026-12-17', '18:00'),
    endAt: at('2026-12-17', '19:00'),
    status: 'scheduled',
  });
  await insertTask({
    spaceId: exam.id,
    title: 'Mock test #4',
    estimateMin: 180,
    priority: 1,
    startAt: at('2026-12-19', '09:00'),
    endAt: at('2026-12-19', '12:00'),
    status: 'scheduled',
  });
  await insertTask({
    spaceId: exam.id,
    title: 'Email professor re: syllabus',
    estimateMin: 30,
    startAt: at('2026-12-14', '11:00'),
    endAt: at('2026-12-14', '11:30'),
    status: 'skipped',
    reflectionReason: 'deprioritized',
  });
  await insertTask({
    spaceId: exam.id,
    projectId: math.id,
    title: 'Integration by parts drills',
    estimateMin: 90,
    startAt: at('2026-12-17', '09:00'),
    endAt: at('2026-12-17', '10:30'),
    status: 'scheduled',
  });

  // Math practice current-week occurrences (streak continuation).
  for (const [d, status, time, slot] of [
    ['2026-12-14', 'done', '14:00', 0],
    ['2026-12-15', 'done', '14:00', 0],
    ['2026-12-16', 'scheduled', '16:00', 0],
    ['2026-12-16', 'scheduled', '22:00', 1],
  ] as Array<[string, 'done' | 'scheduled', string, number]>) {
    await insertTask({
      spaceId: exam.id,
      projectId: math.id,
      title: mathTitle(d),
      estimateMin: 60,
      startAt: at(d, time),
      endAt: at(d, time) + 3600000,
      routineId: mathPractice.id,
      occurrenceDate: d,
      occurrenceSlot: slot,
      status,
      ...(status === 'done' ? { finishedAt: at(d, time) + 3600000, actualDurationMin: 60 } : {}),
    });
  }

  // ---- events (current week) ----
  const insertEvent = (e: EventInsert): Promise<{ id: string }> => r.events.insert(e);

  await insertEvent({
    spaceId: personal.id,
    title: 'Lunch with Priya',
    allDay: false,
    floating: false,
    busy: true,
    tz: TZ,
    startAt: at('2026-12-16', '13:00'),
    endAt: at('2026-12-16', '14:00'),
  });
  await insertEvent({
    spaceId: exam.id,
    title: 'Coaching class',
    allDay: false,
    floating: false,
    busy: true,
    tz: TZ,
    startAt: at('2026-12-01', '17:00'),
    endAt: at('2026-12-01', '19:00'),
    recurrence: weeklyRule({ 2: [['17:00', '19:00']], 4: [['17:00', '19:00']] }, '2026-12-01'),
  });
  await insertEvent({
    spaceId: personal.id,
    title: 'Dentist',
    allDay: false,
    floating: false,
    busy: true,
    tz: TZ,
    startAt: at('2026-12-17', '11:30'),
    endAt: at('2026-12-17', '12:15'),
  });
  await insertEvent({
    spaceId: birthdays.id,
    title: 'Alex',
    allDay: true,
    floating: true,
    busy: false,
    tz: 'UTC',
    startDate: '2026-12-18',
    recurrence: {
      preset: 'yearly',
      freq: 'yearly',
      interval: 1,
      startsOn: '1996-12-18',
      ends: { type: 'never' },
      exceptions: [],
      yearly: { month: 12, day: 18 },
    },
    sinceYear: 1996,
    sinceLabel: 'turns',
  });
  await insertEvent({
    spaceId: holidays.id,
    title: 'Winter break starts',
    allDay: true,
    floating: true,
    busy: false,
    tz: 'UTC',
    startDate: '2026-12-19',
  });

  // ---- blocks (learned + explicit) ----
  await r.blocks.insert({
    kind: 'learned',
    name: 'Lunch?',
    weekdays: [1, 2, 3, 4, 5],
    start: '12:00',
    end: '13:00',
    confidence: 0.82,
    source: 'history',
    evidence: {},
  });
  await r.blocks.insert({
    kind: 'explicit',
    name: 'Commute',
    weekdays: [2, 4],
    start: '16:15',
    end: '17:00',
    source: 'manual',
    evidence: {},
  });

  // ---- rescheduled activity (golden: 2 inside Dec 7–13, 1 outside) ----
  const callBankTask = await r.tasks
    .listByStatus('scheduled')
    .then((ts) => ts.find((t) => t.title === 'Call bank'));
  const gymTask = await r.tasks
    .listByStatus('done')
    .then((ts) => ts.find((t) => t.title === 'Gym legs'));
  if (callBankTask)
    await r.taskActivity.append({
      taskId: callBankTask.id,
      at: at('2026-12-08', '12:00'),
      kind: 'rescheduled',
    });
  if (gymTask)
    await r.taskActivity.append({
      taskId: gymTask.id,
      at: at('2026-12-10', '15:00'),
      kind: 'rescheduled',
    });
  const reviewTask = await r.tasks
    .listByStatus('scheduled')
    .then((ts) => ts.find((t) => t.title === 'Weekly review'));
  if (reviewTask)
    await r.taskActivity.append({
      taskId: reviewTask.id,
      at: at('2026-12-20', '09:00'),
      kind: 'rescheduled',
    });

  // ---- stored reports for past weeks (sample percentages) ----
  const prevRoutines: WeeklyReportData['routines'] = [
    {
      routineId: mathPractice.id,
      title: 'Math practice',
      adherence: 0.86,
      currentStreak: 6,
      bestStreak: 10,
    },
    {
      routineId: physicsRevision.id,
      title: 'Physics revision',
      adherence: 0.75,
      currentStreak: 3,
      bestStreak: 5,
    },
  ];
  const reportWeeks: Array<[string, number, number, number | null, boolean]> = [
    ['2026-11-16', 0.7, 0.68, null, false],
    ['2026-11-23', 0.82, 0.78, 0.12, false],
    ['2026-11-30', 0.64, 0.58, -0.18, false],
    ['2026-12-07', 0.78, 0.71, 0.14, true],
  ];
  for (const [weekStart, time, count, delta, stale] of reportWeeks) {
    await r.weeklyReports.upsert({
      weekStart,
      fromAt: at(weekStart, '07:00'),
      toAt: at(addDays(weekStart, 7), '07:00'),
      partial: false,
      generatedAt: now,
      stale,
      data: pastReport(time, count, delta, weekStart === '2026-11-30' ? prevRoutines : []),
    });
  }
}

function addDays(date: LocalDate, n: number): LocalDate {
  return Temporal.PlainDate.from(date).add({ days: n }).toString();
}
