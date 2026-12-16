import type {
  EpochMs,
  Id,
  LocalDate,
  LocalTime,
  Minutes,
  Priority,
  ReminderRule,
  RoutineDraft,
  TaskDraft,
  EventDraft,
  TimeZone,
  Weekday,
} from '@prime/contracts';
import * as chrono from 'chrono-node';
import { compilePreset } from '../recurrence/index.ts';
import { toLocal } from '../time/index.ts';
import { resolveDeadlineForDate } from '../time/datetime.ts';

export type QuickAddTokenType =
  | 'space'
  | 'priority'
  | 'due'
  | 'duration'
  | 'datetime'
  | 'reminder'
  | 'recurrence';

export type QuickAddToken = {
  type: QuickAddTokenType;
  start: number;
  end: number;
  value: unknown;
  valid: boolean;
};

export type QuickAddDefaults = {
  defaultEstimateMin: number;
  defaultPriority: Priority;
  lastUsedSpaceId?: Id;
};

export type QuickAddContext = {
  now: EpochMs;
  tz: TimeZone;
  weekStart: Weekday;
  spaces: { id: Id; name: string; projects: { id: Id; name: string }[] }[];
  defaults: QuickAddDefaults;
};

export type QuickAddResult = {
  kind: 'task' | 'event' | 'routine';
  title: string;
  tokens: QuickAddToken[];
  draft: TaskDraft | EventDraft | RoutineDraft;
  needsRoutineEditor: boolean;
};

type Word = { text: string; start: number; end: number };

const WEEKDAY_MAP: Record<string, Weekday> = {
  mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function slugify(name: string): string {
  return name.toLowerCase().replace(/\s+/g, '-');
}

function splitWords(input: string): Word[] {
  const words: Word[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input)) !== null) {
    words.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  }
  return words;
}

function addLocalTime(lt: LocalTime, mins: Minutes): LocalTime {
  const [h, m] = lt.split(':').map(Number);
  const total = (((h as number) * 60 + (m as number) + mins) % (24 * 60) + 24 * 60) % (24 * 60);
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

/**
 * chrono resolves relative to a JS Date's local components. We build a ref whose
 * local components equal the user's wall clock (in `tz`) so relative words resolve
 * in the user's TZ; chrono results are read back via get() (user-local frame) and
 * converted with Temporal, independent of the process TZ.
 */
function chronoRefDate(now: EpochMs, tz: TimeZone): Date {
  const { date, time } = toLocal(now, tz);
  const [y, mo, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  return new Date(y as number, (mo as number) - 1, d as number, hh as number, mm as number, 0);
}

function chronoLocalDate(comp: chrono.ParsedComponents): LocalDate {
  return `${comp.get('year')}-${pad2(comp.get('month') ?? 1)}-${pad2(comp.get('day') ?? 1)}`;
}

function chronoLocalTime(comp: chrono.ParsedComponents): LocalTime {
  return `${pad2(comp.get('hour') ?? 0)}:${pad2(comp.get('minute') ?? 0)}`;
}

function chronoToInstant(comp: chrono.ParsedComponents, tz: TimeZone): EpochMs {
  return Temporal.PlainDateTime.from(`${chronoLocalDate(comp)}T${chronoLocalTime(comp)}`)
    .toZonedDateTime(tz, { disambiguation: 'compatible' })
    .epochMilliseconds;
}

function resolveSpace(
  spaceSlug: string,
  projectSlug: string | null,
  ctx: QuickAddContext,
): { spaceId: Id; projectId?: Id } | null {
  const space = ctx.spaces.find((s) => slugify(s.name).startsWith(spaceSlug));
  if (!space) return null;
  if (projectSlug) {
    const proj = space.projects.find((p) => slugify(p.name).startsWith(projectSlug));
    if (!proj) return null;
    return { spaceId: space.id, projectId: proj.id };
  }
  return { spaceId: space.id };
}

function parseDurationWord(word: string): Minutes | null {
  const m = /^(\d+(?:\.\d+)?h)?(\d+m)?$/i.exec(word);
  if (!m) return null;
  const h = m[1];
  const mm = m[2];
  if (!h && !mm) return null;
  return Math.round((h ? parseFloat(h) : 0) * 60 + (mm ? parseInt(mm, 10) : 0));
}

function parseReminder(word: string): number | null {
  const m = /^\^(\d+)(m|h|d)$/i.exec(word);
  if (!m) return null;
  const mult = (m[2] as string).toLowerCase() === 'h' ? 60 : (m[2] as string).toLowerCase() === 'd' ? 1440 : 1;
  return parseInt(m[1] as string, 10) * mult;
}

function parseRecurrence(
  word: string,
): { preset: 'daily' | 'weekdays' | 'weekly'; weekdays?: Weekday[]; raw: string } | null {
  const m = /^\*(.+)$/i.exec(word);
  if (!m) return null;
  const raw = word;
  const inner = (m[1] as string).toLowerCase();
  if (inner === 'daily') return { preset: 'daily', raw };
  if (inner === 'weekdays') return { preset: 'weekdays', raw };
  const parts = inner.split(',');
  const weekdays = parts.map((p) => WEEKDAY_MAP[p.trim()]).filter((w): w is Weekday => w !== undefined);
  if (weekdays.length > 0 && weekdays.length === parts.length) return { preset: 'weekly', weekdays, raw };
  return null;
}

// Build the chrono input from unconsumed words, mapping each output char back to an
// original input offset. "tmrw" is expanded to "tomorrow" (length changes handled).
function buildRest(words: Word[], consumed: Set<number>): { text: string; map: number[] } {
  let text = '';
  const map: number[] = [];
  let first = true;
  for (let i = 0; i < words.length; i++) {
    if (consumed.has(i)) continue;
    const w = words[i] as Word;
    if (!first) {
      text += ' ';
      map.push(map[map.length - 1] as number);
    }
    first = false;
    if (/^tmrw$/i.test(w.text)) {
      for (let k = 0; k < 'tomorrow'.length; k++) {
        text += 'tomorrow'[k];
        map.push(Math.min(w.start + k, w.end - 1));
      }
    } else {
      for (let k = 0; k < w.text.length; k++) {
        text += w.text[k];
        map.push(w.start + k);
      }
    }
  }
  return { text, map };
}

function buildTitle(input: string, ranges: [number, number][]): string {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  let out = '';
  let pos = 0;
  for (const [s, e] of sorted) {
    if (s > pos) out += input.slice(pos, s);
    pos = Math.max(pos, e);
  }
  out += input.slice(pos);
  return out.split(/\s+/).filter(Boolean).join(' ');
}

export function highlightSegments(
  input: string,
  tokens: QuickAddToken[],
): { text: string; tokenType: QuickAddTokenType | null; valid: boolean }[] {
  const n = input.length;
  const type: (QuickAddTokenType | null)[] = new Array(n).fill(null);
  const valid: boolean[] = new Array(n).fill(true);
  for (const t of tokens) {
    for (let i = Math.max(0, t.start); i < Math.min(n, t.end); i++) {
      type[i] = t.type;
      valid[i] = t.valid;
    }
  }
  const out: { text: string; tokenType: QuickAddTokenType | null; valid: boolean }[] = [];
  let i = 0;
  while (i < n) {
    let j = i + 1;
    while (j < n && type[j] === type[i] && valid[j] === valid[i]) j++;
    out.push({ text: input.slice(i, j), tokenType: type[i] as QuickAddTokenType | null, valid: valid[i] as boolean });
    i = j;
  }
  return out;
}

export function parseQuickAdd(input: string, ctx: QuickAddContext): QuickAddResult {
  const { now, tz } = ctx;
  const defaults = ctx.defaults;
  const refDate = chronoRefDate(now, tz);
  const today = toLocal(now, tz).date;

  const tokens: QuickAddToken[] = [];
  const consumedRanges: [number, number][] = [];
  const consumed = new Set<number>();

  let spaceValue: { spaceId: Id; projectId?: Id } | null = null;
  let priority: Priority | null = null;
  let duration: Minutes | null = null;
  let dueValue: LocalDate | null = null;
  const reminders: number[] = []; // offsetMin per reminder token, in order
  let recurrence: ReturnType<typeof parseRecurrence> = null;
  let hasRecurrenceToken = false;
  let isEvent = false;

  const words = splitWords(input);
  const spaceSlugMatch = /^#([\w-]+)(?:\/([\w-]+))?$/i;
  for (let i = 0; i < words.length; i++) {
    const w = words[i] as Word;
    const { text, start, end } = w;
    const consume = () => {
      consumed.add(i);
      consumedRanges.push([start, end]);
    };

    if (/^@event$/i.test(text)) {
      isEvent = true;
      consume();
      continue;
    }
    const spaceM = spaceSlugMatch.exec(text);
    if (spaceM) {
      spaceValue = resolveSpace(spaceM[1] as string, spaceM[2] ?? null, ctx);
      tokens.push({
        type: 'space',
        start,
        end,
        value: spaceValue ?? { spaceId: '' },
        valid: spaceValue !== null,
      });
      consume();
      continue;
    }
    const prioM = /^!p([1-4])$/i.exec(text);
    if (prioM) {
      priority = parseInt(prioM[1] as string, 10) as Priority;
      tokens.push({ type: 'priority', start, end, value: priority, valid: true });
      consume();
      continue;
    }
    const dueM = /^due:(.+)$/i.exec(text);
    if (dueM) {
      const res = chrono.parse(dueM[1] as string, refDate, { forwardDate: true })[0];
      const date = res ? chronoLocalDate(res.start) : null;
      dueValue = date;
      tokens.push({ type: 'due', start, end, value: date ? { date } : null, valid: date !== null });
      consume();
      continue;
    }
    const dur = parseDurationWord(text);
    if (dur !== null) {
      if (duration === null) duration = dur;
      tokens.push({ type: 'duration', start, end, value: dur, valid: true });
      consume();
      continue;
    }
    const rem = parseReminder(text);
    if (rem !== null) {
      reminders.push(rem);
      tokens.push({ type: 'reminder', start, end, value: { offsetMin: rem }, valid: true });
      consume();
      continue;
    }
    if (text.startsWith('*')) {
      hasRecurrenceToken = true;
      const rec = parseRecurrence(text);
      recurrence = rec;
      tokens.push({ type: 'recurrence', start, end, value: rec ?? { raw: text }, valid: rec !== null });
      consume();
      continue;
    }
  }

  // datetime from the remaining text
  let dt: {
    start: EpochMs;
    end?: EpochMs;
    date: LocalDate;
    time: LocalTime;
    isOnlyDate: boolean;
    hasExplicitDate: boolean;
  } | null = null;
  const rest = buildRest(words, consumed);
  const chronoResults = chrono.parse(rest.text, refDate, { forwardDate: true });
  const first = chronoResults[0];
  if (first) {
    const restStart = first.index;
    const restEnd = restStart + first.text.length;
    const origStart = rest.map[restStart] as number;
    const origEnd = (rest.map[restEnd - 1] as number) + 1;
    consumedRanges.push([origStart, origEnd]);
    const comp = first.start;
    const start = chronoToInstant(comp, tz);
    let end: EpochMs | undefined;
    if (first.end) end = chronoToInstant(first.end, tz);
    const isOnlyDate = !comp.isCertain('hour') && !comp.isCertain('minute');
    const hasExplicitDate =
      comp.isCertain('weekday') || comp.isCertain('day') || comp.isCertain('month') || comp.isCertain('year');
    dt = { start, end, date: chronoLocalDate(comp), time: chronoLocalTime(comp), isOnlyDate, hasExplicitDate };
    tokens.push({
      type: 'datetime',
      start: origStart,
      end: origEnd,
      value: {
        start,
        end,
        date: dt.date,
        allDay: dt.isOnlyDate,
      },
      valid: true,
    });
  }

  const kind: 'task' | 'event' | 'routine' = isEvent ? 'event' : hasRecurrenceToken ? 'routine' : 'task';
  const title = buildTitle(input, consumedRanges);
  const spaceId = spaceValue?.spaceId ?? defaults.lastUsedSpaceId ?? '';
  const projectId = spaceValue?.projectId;
  const estimateMin = duration ?? defaults.defaultEstimateMin;
  const resolvedPriority = priority ?? defaults.defaultPriority;

  const hasStart = dt !== null && !dt.isOnlyDate;

  // reminder rules
  let ruleIndex = 0;
  const reminderRules: ReminderRule[] = reminders.map((offsetMin) => ({
    id: `qa-${ruleIndex++}`,
    anchor: hasStart ? 'start' : 'deadline',
    offsetMin,
    channels: 'all',
    allowAtNight: false,
  }));

  let needsRoutineEditor = false;

  let draft: TaskDraft | EventDraft | RoutineDraft;

  if (kind === 'event') {
    const e: EventDraft = {
      spaceId,
      title,
      tz,
      remindersMode: reminderRules.length ? 'custom' : undefined,
      reminders: reminderRules.length ? reminderRules : undefined,
    };
    if (dt) {
      if (dt.isOnlyDate) {
        e.allDay = true;
        e.startDate = dt.date;
        e.endDate = dt.date;
      } else {
        e.allDay = false;
        e.startAt = dt.start;
        e.endAt = dt.end ?? dt.start + estimateMin * 60000;
      }
    } else {
      e.allDay = true;
      e.startDate = today;
      e.endDate = today;
    }
    draft = e;
  } else if (kind === 'routine') {
    const rec = recurrence;
    const hasTime = dt !== null && !dt.isOnlyDate;
    const startsOn = dt !== null && dt.hasExplicitDate && !dt.isOnlyDate ? dt.date : today;
    const r: RoutineDraft = {
      spaceId,
      title,
      mode: 'fixed',
      estimateMin,
      priority: resolvedPriority,
      schedule: [],
    };
    if (projectId) r.projectId = projectId;
    if (rec && hasTime && dt) {
      const slot = { start: dt.time, end: addLocalTime(dt.time, estimateMin) };
      const rule = compilePreset({
        preset: rec.preset,
        startsOn,
        ends: { type: 'never' },
        slots: [slot],
        ...(rec.preset === 'weekly' ? { weekdays: rec.weekdays } : {}),
      });
      r.schedule = [{ effectiveFrom: startsOn, mode: 'fixed', rule }];
      needsRoutineEditor = false;
    } else {
      needsRoutineEditor = true;
      if (rec) {
        const rule = compilePreset({
          preset: rec.preset,
          startsOn,
          ends: { type: 'never' },
          slots: [],
          ...(rec.preset === 'weekly' ? { weekdays: rec.weekdays } : {}),
        });
        r.schedule = [{ effectiveFrom: startsOn, mode: 'fixed', rule }];
      }
    }
    draft = r;
  } else {
    // task
    const t: TaskDraft = {
      spaceId,
      title,
      estimateMin,
      priority: resolvedPriority,
    };
    if (projectId) t.projectId = projectId;
    if (reminderRules.length) {
      t.remindersMode = 'custom';
      t.reminders = reminderRules;
    }
    if (dt) {
      if (dt.isOnlyDate) {
        // date-only task token → deadline unless a due: token already provides one
        if (dueValue === null) {
          t.deadlineAt = resolveDeadlineForDate(dt.date, tz);
          t.deadlineAllDay = true;
          const tok = tokens.find((x) => x.type === 'datetime');
          if (tok) tok.valid = true;
        } else {
          const tok = tokens.find((x) => x.type === 'datetime');
          if (tok) tok.valid = false;
        }
      } else {
        t.startAt = dt.start;
        t.endAt = dt.end ?? dt.start + estimateMin * 60000;
      }
    }
    if (dueValue !== null) {
      t.deadlineAt = resolveDeadlineForDate(dueValue, tz);
      t.deadlineAllDay = true;
    }
    draft = t;
  }

  return { kind, title, tokens, draft, needsRoutineEditor };
}