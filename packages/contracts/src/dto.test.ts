import { describe, expect, it } from 'vitest';
import { newId, PALETTE_COLORS, PaletteColorSchema } from './primitives.ts';
import { TaskDTOSchema } from './dto/task.ts';
import { EventDTOSchema, EventInstanceDTOSchema } from './dto/event.ts';
import { RoutineDTOSchema } from './dto/routine.ts';
import { ExportDataSchema } from './dto/export.ts';

// TaskDTO exposes version+updatedAt but not createdAt; others carry createdAt.
const base = { id: newId(), spaceId: newId(), updatedAt: 1_700_000_000_000, version: 1 };
const baseWithCreatedAt = { ...base, createdAt: 1_700_000_000_000 };

describe('DTO round-trips', () => {
  it('TaskDTO (done with completion)', () => {
    const task = {
      ...base,
      projectId: newId(),
      title: 'Study algebra',
      notesMd: '**notes**',
      templateValues: { chapter: '4.2' },
      estimateMin: 60,
      startAt: 1_700_000_000_000,
      endAt: 1_700_000_003_600,
      deadlineAt: null,
      deadlineAllDay: false,
      priority: 1,
      status: 'done',
      remindersMode: 'inherit',
      reminders: [],
      routineId: null,
      occurrenceDate: null,
      periodKey: null,
      detached: false,
      completion: {
        startedAt: 1_700_000_000_000,
        finishedAt: 1_700_000_002_400,
        durationMin: 40,
        reflectionKind: 'early',
        reflectionReason: 'productive',
        reflectionText: 'flow',
        autoSkipped: false,
        logged: false,
      },
      missed: false,
      missedAt: null,
      autoSkipAt: null,
      nightPlaced: false,
      hasNotes: true,
      timerRunning: false,
    };
    expect(TaskDTOSchema.parse(task)).toEqual(task);
  });

  it('TaskDTO (unscheduled, skipped with skip reason)', () => {
    const task = {
      ...base,
      projectId: null,
      title: 'Buy shoes',
      notesMd: '',
      templateValues: {},
      estimateMin: 45,
      startAt: null,
      endAt: null,
      deadlineAt: 1_700_000_000_000,
      deadlineAllDay: true,
      priority: 4,
      status: 'skipped',
      remindersMode: 'none',
      reminders: [],
      routineId: null,
      occurrenceDate: null,
      periodKey: null,
      detached: false,
      completion: {
        startedAt: null,
        finishedAt: null,
        durationMin: 0,
        reflectionKind: null,
        reflectionReason: 'no_time',
        reflectionText: null,
        autoSkipped: false,
        logged: false,
      },
      missed: true,
      missedAt: 1_700_000_003_600,
      autoSkipAt: null,
      nightPlaced: false,
      hasNotes: false,
      timerRunning: false,
    };
    expect(TaskDTOSchema.parse(task)).toEqual(task);
  });

  it('EventDTO with recurrence + overrides', () => {
    const event = {
      ...baseWithCreatedAt,
      projectId: null,
      title: 'Coaching class',
      notesMd: '',
      allDay: false,
      floating: false,
      busy: true,
      tz: 'Europe/Berlin',
      startAt: 1_700_000_000_000,
      endAt: 1_700_000_007_200,
      startLocal: null,
      endLocal: null,
      startDate: null,
      endDate: null,
      recurrence: {
        preset: 'weekly',
        freq: 'weekly',
        interval: 1,
        rows: [{ weekdays: [2, 4], slots: [] }],
        startsOn: '2026-12-01',
        ends: { type: 'never' },
        exceptions: [],
      },
      sinceYear: null,
      sinceLabel: null,
      remindersMode: 'inherit',
      reminders: [],
      icsUid: 'abc@google.com',
      seriesParentId: null,
      overrides: [
        { occurrenceKey: '2026-12-24', cancelled: true, patch: {} },
      ],
    };
    expect(EventDTOSchema.parse(event)).toEqual(event);
  });

  it('EventInstanceDTO', () => {
    const instance = {
      key: `${base.id}@2026-12-16`,
      eventId: base.id,
      spaceId: base.spaceId,
      projectId: null,
      title: 'Birthday',
      notesMd: '',
      allDay: true,
      floating: true,
      busy: false,
      startAt: 1_700_000_000_000,
      endAt: 1_700_000_086_400,
      startDate: '2026-12-18',
      endDate: '2026-12-18',
      recurring: true,
      sinceLabel: 'Alex turns 30',
      remindersMode: 'inherit',
      reminders: [],
      version: 1,
    };
    expect(EventInstanceDTOSchema.parse(instance)).toEqual(instance);
  });

  it('RoutineDTO with flexible schedule', () => {
    const routine = {
      ...baseWithCreatedAt,
      projectId: newId(),
      title: 'Physics revision',
      mode: 'flexible',
      schedule: [
        {
          effectiveFrom: '2026-11-30',
          mode: 'flexible',
          rule: {
            count: 3,
            period: 'week',
            durationMin: 90,
            windows: [{ weekdays: [1, 2, 3, 4, 5], start: '09:00', end: '12:00' }],
            minGapDays: 1,
            startsOn: '2026-11-30',
            ends: { type: 'never' },
          },
        },
      ],
      estimateMin: 90,
      priority: 2,
      remindersMode: 'inherit',
      reminders: [],
      noteTemplate: [{ id: 'f1', label: 'Chapter', type: 'text' }],
      defaultNotesMd: '',
      archivedAt: null,
    };
    expect(RoutineDTOSchema.parse(routine)).toEqual(routine);
  });

  it('ExportData round-trips an empty account', () => {
    const data = {
      format: 'prime-export',
      version: 1,
      exportedAt: 1_700_000_000_000,
      settings: ExportDataSchema.shape.settings.parse({}),
      spaces: [],
      projects: [],
      tasks: [],
      taskActivity: [],
      timeEntries: [],
      events: [],
      eventOverrides: [],
      routines: [],
      blocks: [],
      weeklyReports: [],
    };
    expect(ExportDataSchema.parse(data)).toEqual(data);
  });
});

describe('PaletteColorSchema', () => {
  it('accepts every preset color name', () => {
    for (const color of PALETTE_COLORS) {
      expect(PaletteColorSchema.parse(color)).toBe(color);
    }
  });

  it('accepts valid #RRGGBB hex strings in upper and lower case', () => {
    for (const hex of ['#FF5500', '#ff5500', '#00aaff', '#000000', '#FFFFFF', '#12Ab34']) {
      expect(PaletteColorSchema.parse(hex)).toBe(hex);
    }
  });

  it('rejects invalid colors', () => {
    for (const bad of ['chartreuse', '#fff', '#GGGGGG', '123456', '#12345', '#1234567', '']) {
      expect(PaletteColorSchema.safeParse(bad).success).toBe(false);
    }
  });
});
