import { describe, expect, it } from 'vitest';
import { parseQuickAdd, highlightSegments } from './index.ts';
import type { QuickAddContext, QuickAddDefaults, QuickAddResult } from './parse.ts';
import { toInstant, addDays } from '../time/index.ts';
import { resolveDeadlineForDate } from '../time/datetime.ts';
import type { TaskDraft, EventDraft, RoutineDraft } from '@prime/contracts';

const ber = 'Europe/Berlin';
const now = toInstant('2026-12-16', '15:12', ber); // Wed 2026-12-16 15:12 Berlin
const today = '2026-12-16';
const d17 = '2026-12-17';
const d18 = '2026-12-18';
const d22 = '2026-12-22';

const spaces = [
  { id: 's-exam', name: 'Exam', projects: [
    { id: 'p-math', name: 'Math' },
    { id: 'p-physics', name: 'Physics' },
    { id: 'p-chem', name: 'Chemistry' },
  ] },
  { id: 's-fitness', name: 'Fitness', projects: [] },
  { id: 's-personal', name: 'Personal', projects: [] },
  { id: 's-birthdays', name: 'Birthdays', projects: [] },
  { id: 's-holidays', name: 'Holidays', projects: [] },
];

const defaults: QuickAddDefaults = { defaultEstimateMin: 30, defaultPriority: 3, lastUsedSpaceId: 's-personal' };

const ctx: QuickAddContext = { now, tz: ber, weekStart: 1, spaces, defaults };

const t17_0900 = toInstant(d17, '09:00', ber);
const t17_1030 = toInstant(d17, '10:30', ber);
const t17_1400 = toInstant(d17, '14:00', ber);
const t17_1530 = toInstant(d17, '15:30', ber);
const t18_2359 = resolveDeadlineForDate(d18, ber);
const d22deadline = resolveDeadlineForDate(d22, ber);
const d17deadline = resolveDeadlineForDate(d17, ber);
const dstStart = toInstant('2027-03-28', '09:00', ber);

type Case = { name: string; input: string; assert: (r: QuickAddResult) => void };
const task = (r: QuickAddResult) => r.draft as TaskDraft;
const evt = (r: QuickAddResult) => r.draft as EventDraft;
const routine = (r: QuickAddResult) => r.draft as RoutineDraft;

const cases: Case[] = [
  {
    name: 'PLAN example verbatim',
    input: 'Study algebra tmrw 14:00 1h30m #exam/math !p1 due:fri ^1h',
    assert: (r) => {
      expect(r.kind).toBe('task');
      expect(r.title).toBe('Study algebra');
      expect(r.needsRoutineEditor).toBe(false);
      const d = task(r);
      expect(d.startAt).toBe(t17_1400);
      expect(d.endAt).toBe(t17_1530);
      expect(d.estimateMin).toBe(90);
      expect(d.priority).toBe(1);
      expect(d.spaceId).toBe('s-exam');
      expect(d.projectId).toBe('p-math');
      expect(d.deadlineAt).toBe(t18_2359);
      expect(d.deadlineAllDay).toBe(true);
      expect(d.remindersMode).toBe('custom');
      expect(d.reminders).toEqual([
        { id: 'qa-0', anchor: 'start', offsetMin: 60, channels: 'all', allowAtNight: false },
      ]);
      const types = r.tokens.map((t) => t.type);
      expect(types).toContain('space');
      expect(types).toContain('priority');
      expect(types).toContain('due');
      expect(types).toContain('duration');
      expect(types).toContain('reminder');
      expect(types).toContain('datetime');
    },
  },
  {
    name: 'plain task, no tokens → unscheduled with defaults',
    input: 'Read chapter 3',
    assert: (r) => {
      expect(r.kind).toBe('task');
      expect(r.title).toBe('Read chapter 3');
      const d = task(r);
      expect(d.startAt).toBeUndefined();
      expect(d.deadlineAt).toBeUndefined();
      expect(d.estimateMin).toBe(30);
      expect(d.priority).toBe(3);
      expect(d.spaceId).toBe('s-personal');
    },
  },
  {
    name: 'space + duration',
    input: '#fitness run 30m',
    assert: (r) => {
      expect(task(r).spaceId).toBe('s-fitness');
      expect(task(r).estimateMin).toBe(30);
      expect(r.title).toBe('run');
    },
  },
  {
    name: 'unknown space → invalid token, last-used space',
    input: '#nope thing',
    assert: (r) => {
      const tok = r.tokens.find((t) => t.type === 'space');
      expect(tok?.valid).toBe(false);
      expect(task(r).spaceId).toBe('s-personal');
      expect(r.title).toBe('thing');
    },
  },
  {
    name: 'priority token',
    input: '!p2 urgent',
    assert: (r) => {
      expect(task(r).priority).toBe(2);
      expect(r.title).toBe('urgent');
    },
  },
  {
    name: '!p5 not a valid priority → stays in title',
    input: '!p5 stays',
    assert: (r) => {
      expect(r.title).toBe('!p5 stays');
      expect(task(r).priority).toBe(3);
      expect(r.tokens.find((t) => t.type === 'priority')).toBeUndefined();
    },
  },
  {
    name: 'due:fri',
    input: 'finish thing due:fri',
    assert: (r) => {
      expect(task(r).deadlineAt).toBe(t18_2359);
      expect(task(r).deadlineAllDay).toBe(true);
      expect(r.title).toBe('finish thing');
    },
  },
  {
    name: 'due:2026-12-22',
    input: 'ship due:2026-12-22',
    assert: (r) => {
      expect(task(r).deadlineAt).toBe(d22deadline);
      expect(r.title).toBe('ship');
    },
  },
  {
    name: 'due:22dec',
    input: 'pay due:22dec',
    assert: (r) => {
      expect(task(r).deadlineAt).toBe(d22deadline);
      expect(r.title).toBe('pay');
    },
  },
  {
    name: 'unparseable due → invalid token, no deadline',
    input: 'x due:gibberish',
    assert: (r) => {
      expect(r.tokens.find((t) => t.type === 'due')?.valid).toBe(false);
      expect(task(r).deadlineAt).toBeUndefined();
    },
  },
  {
    name: 'tomorrow 9am 1h30m',
    input: 'submit tomorrow 9am 1h30m',
    assert: (r) => {
      const d = task(r);
      expect(d.startAt).toBe(t17_0900);
      expect(d.endAt).toBe(t17_1030);
      expect(d.estimateMin).toBe(90);
      expect(r.title).toBe('submit');
    },
  },
  {
    name: 'chrono range sets end (14:00-15:30)',
    input: 'meeting 14:00-15:30',
    assert: (r) => {
      const d = task(r);
      expect(d.startAt).toBe(t17_1400);
      expect(d.endAt).toBe(t17_1530);
      expect(r.title).toBe('meeting');
    },
  },
  {
    name: 'tmrw alias → date-only deadline',
    input: 'cleanup tmrw',
    assert: (r) => {
      expect(r.kind).toBe('task');
      const d = task(r);
      expect(d.deadlineAt).toBe(d17deadline);
      expect(d.startAt).toBeUndefined();
      expect(r.title).toBe('cleanup');
    },
  },
  {
    name: '@event fri → all-day that date',
    input: '@event lunch fri',
    assert: (r) => {
      expect(r.kind).toBe('event');
      const e = evt(r);
      expect(e.allDay).toBe(true);
      expect(e.startDate).toBe(d18);
      expect(e.endDate).toBe(d18);
      expect(e.tz).toBe(ber);
      expect(r.title).toBe('lunch');
    },
  },
  {
    name: '@event with no date → all-day today',
    input: '@event standup',
    assert: (r) => {
      expect(r.kind).toBe('event');
      const e = evt(r);
      expect(e.allDay).toBe(true);
      expect(e.startDate).toBe(today);
      expect(e.endDate).toBe(today);
      expect(r.title).toBe('standup');
    },
  },
  {
    name: 'timed event',
    input: '@event tomorrow 10am brunch',
    assert: (r) => {
      const e = evt(r);
      expect(e.allDay).toBe(false);
      expect(e.startAt).toBe(toInstant(d17, '10:00', ber));
      expect(e.endAt).toBe(toInstant(d17, '10:30', ber));
      expect(r.title).toBe('brunch');
    },
  },
  {
    name: '*weekdays 7am → fixed routine',
    input: '*weekdays 7am gym',
    assert: (r) => {
      expect(r.kind).toBe('routine');
      expect(r.needsRoutineEditor).toBe(false);
      const rt = routine(r);
      expect(rt.mode).toBe('fixed');
      const seg = rt.schedule[0];
      expect(seg).toBeDefined();
      if (seg?.mode === 'fixed') {
        expect(seg.rule.preset).toBe('weekdays');
        expect(seg.rule.freq).toBe('weekly');
        expect(seg.rule.startsOn).toBe(today);
        expect(seg.rule.rows).toEqual([
          { weekdays: [1, 2, 3, 4, 5], slots: [{ start: '07:00', end: '07:30' }] },
        ]);
      }
      expect(r.title).toBe('gym');
    },
  },
  {
    name: '*mon,wed,fri 18:00',
    input: '*mon,wed,fri 18:00 study',
    assert: (r) => {
      expect(r.kind).toBe('routine');
      expect(r.needsRoutineEditor).toBe(false);
      const rt = routine(r);
      const seg = rt.schedule[0];
      if (seg?.mode === 'fixed') {
        expect(seg.rule.preset).toBe('weekly');
        expect(seg.rule.rows).toEqual([{ weekdays: [1, 3, 5], slots: [{ start: '18:00', end: '18:30' }] }]);
      }
      expect(r.title).toBe('study');
    },
  },
  {
    name: '*every 2 weeks → needsRoutineEditor',
    input: '*every 2 weeks review',
    assert: (r) => {
      expect(r.kind).toBe('routine');
      expect(r.needsRoutineEditor).toBe(true);
      expect(r.tokens.find((t) => t.type === 'recurrence')?.valid).toBe(false);
    },
  },
  {
    name: 'routine without time → needsRoutineEditor',
    input: '*daily',
    assert: (r) => {
      expect(r.kind).toBe('routine');
      expect(r.needsRoutineEditor).toBe(true);
      expect(r.tokens.find((t) => t.type === 'recurrence')?.valid).toBe(true);
    },
  },
  {
    name: 'editor-bound routine draft keeps the parsed weekdays',
    input: 'gym *mon,wed',
    assert: (r) => {
      expect(r.kind).toBe('routine');
      expect(r.needsRoutineEditor).toBe(true);
      const seg = routine(r).schedule[0];
      if (seg?.mode === 'fixed' && seg.rule.preset === 'weekly' && seg.rule.rows) {
        expect(seg.rule.rows[0]?.weekdays).toEqual([1, 3]);
      } else {
        expect(seg).toBeDefined();
      }
    },
  },
  {
    name: '*daily 9am run',
    input: '*daily 9am run',
    assert: (r) => {
      expect(r.kind).toBe('routine');
      expect(r.needsRoutineEditor).toBe(false);
      const seg = routine(r).schedule[0];
      if (seg?.mode === 'fixed') {
        expect(seg.rule.preset).toBe('daily');
        expect(seg.rule.startsOn).toBe(today);
        expect(seg.rule.slots).toEqual([{ start: '09:00', end: '09:30' }]);
      }
    },
  },
  {
    name: '*mon 18:00 yoga',
    input: '*mon 18:00 yoga',
    assert: (r) => {
      const seg = routine(r).schedule[0];
      if (seg?.mode === 'fixed') {
        expect(seg.rule.rows).toEqual([{ weekdays: [1], slots: [{ start: '18:00', end: '18:30' }] }]);
      }
      expect(r.title).toBe('yoga');
    },
  },
  {
    name: '^15m with no start → deadline anchor',
    input: 'study ^15m',
    assert: (r) => {
      const d = task(r);
      expect(d.remindersMode).toBe('custom');
      expect(d.reminders).toEqual([
        { id: 'qa-0', anchor: 'deadline', offsetMin: 15, channels: 'all', allowAtNight: false },
      ]);
      expect(d.startAt).toBeUndefined();
    },
  },
  {
    name: '^1d with only a deadline → deadline anchor',
    input: 'pay bill due:2026-12-22 ^1d',
    assert: (r) => {
      const d = task(r);
      expect(d.deadlineAt).toBe(d22deadline);
      expect(d.reminders).toEqual([
        { id: 'qa-0', anchor: 'deadline', offsetMin: 1440, channels: 'all', allowAtNight: false },
      ]);
      expect(r.title).toBe('pay bill');
    },
  },
  {
    name: '^30m with a scheduled start → start anchor',
    input: 'task tomorrow 10am ^30m',
    assert: (r) => {
      const d = task(r);
      expect(d.startAt).toBe(toInstant(d17, '10:00', ber));
      expect(d.reminders).toEqual([
        { id: 'qa-0', anchor: 'start', offsetMin: 30, channels: 'all', allowAtNight: false },
      ]);
    },
  },
  {
    name: 'multiple reminders → sequential rule ids',
    input: 'x ^10m ^1h',
    assert: (r) => {
      expect(task(r).reminders).toEqual([
        { id: 'qa-0', anchor: 'deadline', offsetMin: 10, channels: 'all', allowAtNight: false },
        { id: 'qa-1', anchor: 'deadline', offsetMin: 60, channels: 'all', allowAtNight: false },
      ]);
    },
  },
  {
    name: 'date-only task token → deadline',
    input: 'finish report fri',
    assert: (r) => {
      const d = task(r);
      expect(d.deadlineAt).toBe(t18_2359);
      expect(d.startAt).toBeUndefined();
      expect(r.tokens.find((t) => t.type === 'datetime')?.valid).toBe(true);
      expect(r.title).toBe('finish report');
    },
  },
  {
    name: 'date-only task token ignored when due: present',
    input: 'send fri due:2026-12-22',
    assert: (r) => {
      const d = task(r);
      expect(d.deadlineAt).toBe(d22deadline); // from due:, not the fri token
      expect(r.tokens.find((t) => t.type === 'datetime')?.valid).toBe(false);
      expect(r.title).toBe('send');
    },
  },
  {
    name: 'DST-adjacent datetime (2027-03-28 09:00)',
    input: 'meeting 2027-03-28 09:00',
    assert: (r) => {
      expect(task(r).startAt).toBe(dstStart);
      expect(task(r).endAt).toBe(dstStart + 30 * 60000);
    },
  },
  {
    name: 'whitespace collapse in title',
    input: '  call   bank   ',
    assert: (r) => {
      expect(r.title).toBe('call bank');
    },
  },
  {
    name: 'multiple space tokens → last wins',
    input: 'multi #exam #fitness',
    assert: (r) => {
      expect(task(r).spaceId).toBe('s-fitness');
      expect(r.title).toBe('multi');
    },
  },
  {
    name: 'multiple duration words → first wins',
    input: 'double 1h 30m',
    assert: (r) => {
      expect(task(r).estimateMin).toBe(60);
      expect(r.title).toBe('double');
    },
  },
  {
    name: 'space prefix match (#ex matches Exam)',
    input: '#ex math drills',
    assert: (r) => {
      expect(task(r).spaceId).toBe('s-exam');
    },
  },
  {
    name: 'project prefix match (#exam/phy)',
    input: '#exam/phy hw',
    assert: (r) => {
      expect(task(r).spaceId).toBe('s-exam');
      expect(task(r).projectId).toBe('p-physics');
    },
  },
  {
    name: 'unknown project → invalid space token',
    input: '#exam/nowhere hw',
    assert: (r) => {
      expect(r.tokens.find((t) => t.type === 'space')?.valid).toBe(false);
      expect(task(r).spaceId).toBe('s-personal');
    },
  },
  {
    name: 'empty input',
    input: '',
    assert: (r) => {
      expect(r.kind).toBe('task');
      expect(r.title).toBe('');
      expect(r.tokens).toEqual([]);
    },
  },
  {
    name: 'datetime token offsets into original input',
    input: 'call fri 14:00',
    assert: (r) => {
      const tok = r.tokens.find((t) => t.type === 'datetime');
      expect(tok?.start).toBe(5);
      expect(tok?.end).toBe(14);
      expect(r.title).toBe('call');
    },
  },
  {
    name: 'structural token offsets',
    input: '#exam/math !p1 due:fri ^1h 14:00',
    assert: (r) => {
      const space = r.tokens.find((t) => t.type === 'space');
      const prio = r.tokens.find((t) => t.type === 'priority');
      const due = r.tokens.find((t) => t.type === 'due');
      const rem = r.tokens.find((t) => t.type === 'reminder');
      expect([space?.start, space?.end]).toEqual([0, 10]);
      expect([prio?.start, prio?.end]).toEqual([11, 14]);
      expect([due?.start, due?.end]).toEqual([15, 22]);
      expect([rem?.start, rem?.end]).toEqual([23, 26]);
    },
  },
  {
    name: 'tmrw merged datetime offset spans expanded alias',
    input: 'x tmrw 14:00',
    assert: (r) => {
      const tok = r.tokens.find((t) => t.type === 'datetime');
      // "tmrw" at 2..6, "14:00" at 7..12 → token spans 2..12
      expect(tok?.start).toBe(2);
      expect(tok?.end).toBe(12);
      expect(task(r).startAt).toBe(t17_1400);
    },
  },
];

describe('parseQuickAdd', () => {
  for (const c of cases) {
    it(c.name, () => {
      c.assert(parseQuickAdd(c.input, ctx));
    });
  }

  it('renders ordered highlight segments', () => {
    const r = parseQuickAdd('#exam/math !p1 due:fri', ctx);
    const segs = highlightSegments('#exam/math !p1 due:fri', r.tokens);
    const joined = segs.map((s) => s.text).join('');
    expect(joined).toBe('#exam/math !p1 due:fri');
    const spaceSeg = segs.find((s) => s.tokenType === 'space');
    expect(spaceSeg?.text).toBe('#exam/math');
    expect(spaceSeg?.valid).toBe(true);
    const spacer = segs.find((s) => s.tokenType === null);
    expect(spacer).toBeDefined();
  });

  it('invalid space highlighted as invalid segment', () => {
    const r = parseQuickAdd('#nope hi', ctx);
    const segs = highlightSegments('#nope hi', r.tokens);
    const spaceSeg = segs.find((s) => s.tokenType === 'space');
    expect(spaceSeg?.text).toBe('#nope');
    expect(spaceSeg?.valid).toBe(false);
  });
});

describe('helpers round-trip', () => {
  it('addDays matches expected calendar math', () => {
    expect(addDays('2026-12-16', 1)).toBe(d17);
  });
});