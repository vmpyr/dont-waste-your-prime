// Axis/night collapsing rendering, overlap lanes, stack chip (+N) — all
// driven by buildDayModels + the core axis math.
import { describe, expect, it } from 'vitest';
import type { BoundarySettings, CalendarResponse, EventInstanceDTO, SpaceDTO, UserSettings } from '@prime/contracts';
import { buildDayModels, calendarContext, gridItemFromEvent } from './data.ts';

const TZ = 'Europe/Berlin';

const BOUNDARIES: BoundarySettings = {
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
};

function at(date: string, hhmm: string): number {
  const [hh, mm] = hhmm.split(':').map(Number) as [number, number];
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Temporal.ZonedDateTime.from({
    timeZone: TZ,
    year: y,
    month: m,
    day: d,
    hour: hh,
    minute: mm,
  }).epochMilliseconds;
}

function task(
  id: string,
  from: string,
  to: string,
  extra: Record<string, unknown> = {},
  date = '2026-12-16',
): CalendarResponse['tasks'][number] {
  return {
    id,
    spaceId: 'sp-1',
    projectId: null,
    title: `Task ${id}`,
    notesMd: '',
    templateValues: {},
    estimateMin: 60,
    startAt: at(date, from),
    endAt: at(date, to),
    deadlineAt: null,
    deadlineAllDay: false,
    priority: 3,
    status: 'scheduled',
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
    updatedAt: 0,
    ...extra,
  };
}

const SPACES: SpaceDTO[] = [
  {
    id: 'sp-1',
    kind: 'goal',
    name: 'Exam',
    color: 'indigo',
    icon: 'target',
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
  },
];

function response(tasks: CalendarResponse['tasks']): CalendarResponse {
  return { tasks, eventInstances: [], blocks: [], timeEntries: [] };
}

function defaultSettings() {
  return {
    timezone: TZ,
    hour12: false,
    weekStart: 1,
    resolvedLocale: { hour12: false, weekStart: 1 },
    dayBoundaries: BOUNDARIES,
    granularityMin: 15,
    nightRender: 'collapsed',
    monthShowRoutines: true,
  };
}

function ctx(): ReturnType<typeof calendarContext> {
  return calendarContext(defaultSettings() as UserSettings);
}

describe('buildDayModels — axis', () => {
  it('computes a 07:00 → 24:00 collapsed axis', () => {
    const days = buildDayModels(['2026-12-16'], response([task('a', '10:00', '11:00')]), SPACES, {
      ctx: ctx(),
      nightExpanded: false,
    });
    expect(days[0]?.axisStartH).toBe(7);
    expect(days[0]?.axisEndH).toBe(24);
  });
});

describe('buildDayModels — night collapsing', () => {
  it('hides night items when collapsed and reports them for the strip dot', () => {
    const data = response([
      task('day', '10:00', '11:00'),
      task('night', '22:00', '23:00', { nightPlaced: true }),
      task('zone', '00:30', '01:30', {}, '2026-12-17'),
    ]);
    const days = buildDayModels(['2026-12-16'], data, SPACES, { ctx: ctx(), nightExpanded: false });
    const day = days[0];
    expect(day?.blocks.map((b) => b.item.id)).toEqual(['day', 'night']);
    expect(day?.nightItemCount).toBe(2);
    expect(day?.nightDot?.title).toBe('Task night');
    expect(day?.nightSpans).toHaveLength(0);
  });

  it('renders night items and the hatched zone when expanded', () => {
    const data = response([
      task('zone', '00:30', '01:30', {}, '2026-12-17'),
      task('day', '10:00', '11:00'),
    ]);
    const days = buildDayModels(['2026-12-16'], data, SPACES, { ctx: ctx(), nightExpanded: true });
    const day = days[0];
    const zone = day?.blocks.find((b) => b.item.id === 'zone');
    expect(zone?.startH).toBeCloseTo(24.5, 1);
    expect(day?.nightSpans.length).toBeGreaterThan(0);
    expect(day?.nightSpans[0]?.boundaryLabel).toBe('07:00');
  });
});

describe('buildDayModels — overlap lanes + stack chip', () => {
  it('packs overlapping busy items into separate lanes and flags conflict', () => {
    const days = buildDayModels(
      ['2026-12-16'],
      response([task('a', '10:00', '11:00'), task('b', '10:30', '11:30')]),
      SPACES,
      { ctx: ctx(), nightExpanded: false },
    );
    const blocks = days[0]?.blocks ?? [];
    const a = blocks.find((b) => b.item.id === 'a');
    const b = blocks.find((b) => b.item.id === 'b');
    expect(a?.lane).toBe(0);
    expect(b?.lane).toBe(1);
    expect(a?.lanes).toBe(2);
    expect(a?.conflict).toBe(true);
    expect(b?.conflict).toBe(true);
    expect(days[0]?.rails.length).toBeGreaterThan(0);
  });

  it('marks overflow items hidden and exposes the +N count', () => {
    const items = Array.from({ length: 5 }, (_, i) => {
      const start = 10 + i * 0.25;
      const end = start + 2; // 2h spans keep the cluster connected
      return task(
        `t${i}`,
        `${Math.floor(start)}:${String(Math.round((start % 1) * 60)).padStart(2, '0')}`,
        `${Math.floor(end)}:${String(Math.round((end % 1) * 60)).padStart(2, '0')}`,
      );
    });
    const days = buildDayModels(['2026-12-16'], response(items), SPACES, {
      ctx: ctx(),
      nightExpanded: false,
    });
    const hidden = days[0]?.blocks.filter((b) => b.hidden) ?? [];
    expect(hidden.length).toBeGreaterThan(0);
    expect(days[0]?.hiddenCount).toBe(2);
  });
});

describe('block top-px axis math', () => {
  const HOUR_PX = 48;

  it('positions a 09:00 block 96px below the 07:00 origin', () => {
    const days = buildDayModels(['2026-12-16'], response([task('a', '09:00', '10:00')]), SPACES, {
      ctx: ctx(),
      nightExpanded: false,
    });
    const day = days[0];
    const block = day?.blocks.find((b) => b.item.id === 'a');
    expect(day?.axisStartH).toBe(7);
    const topPx = ((block?.startH ?? 0) - (day?.axisStartH ?? 0)) * HOUR_PX;
    expect(topPx).toBe(96);
    expect((block?.durH ?? 0) * HOUR_PX).toBe(48);
  });

  it('uses the earliest day start as the global origin with per-weekday boundaries', () => {
    const mixed: BoundarySettings = {
      perWeekday: true,
      default: { start: '08:00', end: '00:00' },
      days: {
        1: { start: '08:00', end: '00:00' }, // Mon
        2: { start: '08:00', end: '00:00' },
        3: { start: '08:00', end: '00:00' },
        4: { start: '08:00', end: '00:00' },
        5: { start: '08:00', end: '00:00' },
        6: { start: '08:00', end: '00:00' },
        7: { start: '07:00', end: '00:00' }, // Sun starts earlier
      },
    };
    const settings = { ...defaultSettings(), timezone: TZ, dayBoundaries: mixed } as UserSettings;
    const days = buildDayModels(
      ['2026-12-14', '2026-12-20'], // Mon + Sun
      response([task('mon', '09:00', '10:00', {}, '2026-12-14')]),
      SPACES,
      { ctx: calendarContext(settings), nightExpanded: false },
    );
    expect(days[0]?.axisStartH).toBe(7); // Sunday's 07:00 wins
    const mon = days[0];
    const block = mon?.blocks.find((b) => b.item.id === 'mon');
    const topPx = ((block?.startH ?? 0) - (mon?.axisStartH ?? 0)) * HOUR_PX;
    expect(topPx).toBe(96); // 09:00 is 2h after the 07:00 origin
  });
});

describe('gridItemFromEvent — occurrence plumbing', () => {
  function instance(overrides: Partial<EventInstanceDTO> = {}): EventInstanceDTO {
    return {
      key: 'ev-rec@2026-12-17',
      eventId: 'ev-rec',
      spaceId: 'sp-1',
      projectId: null,
      title: 'Standup',
      notesMd: '',
      allDay: false,
      floating: false,
      busy: true,
      startAt: at('2026-12-17', '10:00'),
      endAt: at('2026-12-17', '11:00'),
      startDate: null,
      endDate: null,
      recurring: true,
      sinceLabel: null,
      remindersMode: 'inherit',
      reminders: [],
      version: 1,
      ...overrides,
    };
  }

  it('carries the occurrence key through for recurring instances', () => {
    const item = gridItemFromEvent(instance(), SPACES);
    expect(item.id).toBe('ev-rec@2026-12-17');
    expect(item.eventId).toBe('ev-rec');
    expect(item.occurrenceKey).toBe('ev-rec@2026-12-17');
    expect(item.recurring).toBe(true);
  });

  it('leaves the occurrence key null for single events', () => {
    const item = gridItemFromEvent(
      instance({ key: 'ev-single', eventId: 'ev-single', recurring: false }),
      SPACES,
    );
    expect(item.occurrenceKey).toBeNull();
  });
});
