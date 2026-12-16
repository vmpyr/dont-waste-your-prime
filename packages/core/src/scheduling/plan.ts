import type {
  EpochMs,
  Interval,
  PlanProposal,
  PlanUnfit,
  SoftBlock,
  TimeZone,
  UnfitReason,
  UserSettings,
  Weekday,
} from '@prime/contracts';
import { dayEndInstant, dayStartInstant, logicalDayOf, weekOf } from '../time/boundaries.ts';
import { suggest, type SuggestInput, type SuggestTask, type TargetDeficit } from './suggest.ts';

/** An item to place during plan review (backlog task or unplaced flexible occurrence). */
export type PlanItem = {
  id: string;
  task: SuggestTask;
  targetDeficit?: TargetDeficit | null;
  createdAt?: EpochMs;
};

export type PlanFilters = { onlyHighPriority?: boolean; onlyDeadlines?: boolean };

export type PlanContext = {
  busy: Interval[];
  hardBlocks: Interval[];
  softBlocks: SoftBlock[];
  productivity: number[];
  exclusions?: Record<string, Interval[]>;
  siblingOccurrences?: Record<string, Interval[]>;
};

export type PlanInput = {
  scope: 'day' | 'week';
  now: EpochMs;
  tz: TimeZone;
  settings: UserSettings;
  items: PlanItem[];
  context: PlanContext;
  filters?: PlanFilters;
};

function weekStart(s: UserSettings): Weekday {
  return s.resolvedLocale.weekStart ?? 1;
}

/** Plan day/week: greedy placement of backlog + flexible occurrences. */
export function planDayWeek(input: PlanInput): { proposals: PlanProposal[]; unfit: PlanUnfit[] } {
  const s2 = input.settings.dayBoundaries;
  const day = logicalDayOf(input.now, s2, input.tz);
  const from = Math.max(input.now, dayStartInstant(day, s2, input.tz));
  const to =
    input.scope === 'week' ? weekOf(input.now, s2, input.tz, weekStart(input.settings)).to : dayEndInstant(day, s2, input.tz);
  const range: Interval = { from, to };

  let items = input.items;
  if (input.filters?.onlyHighPriority) items = items.filter((i) => i.task.priority <= 2);
  if (input.filters?.onlyDeadlines) items = items.filter((i) => i.task.deadlineAt != null);
  items = [...items].sort(planOrder);

  const ghosts: Interval[] = [];
  const proposals: PlanProposal[] = [];
  const unfit: PlanUnfit[] = [];

  for (const item of items) {
    const sugInput: SuggestInput = {
      now: input.now,
      tz: input.tz,
      settings: input.settings,
      task: item.task,
      range,
      busy: [...input.context.busy, ...ghosts],
      hardBlocks: input.context.hardBlocks,
      softBlocks: input.context.softBlocks,
      exclusions: input.context.exclusions?.[item.id] ?? [],
      productivity: input.context.productivity,
      siblingOccurrences: input.context.siblingOccurrences?.[item.id] ?? [],
      targetDeficit: item.targetDeficit ?? null,
    };
    const res = suggest(sugInput);
    if (res.slots.length > 0) {
      const top = res.slots[0];
      if (!top) continue;
      proposals.push({ taskId: item.id, startAt: top.startAt, endAt: top.endAt, quality: top.quality, reasons: top.reasons });
      ghosts.push({ from: top.startAt, to: top.endAt });
    } else {
      unfit.push({ taskId: item.id, reason: (res.reasonIfEmpty ?? 'no_free_slot') as UnfitReason });
    }
  }
  return { proposals, unfit };
}

function planOrder(a: PlanItem, b: PlanItem): number {
  const af = a.task.periodKey != null ? 0 : 1;
  const bf = b.task.periodKey != null ? 0 : 1;
  if (af !== bf) return af - bf;
  if (a.task.priority !== b.task.priority) return a.task.priority - b.task.priority;
  const ad = a.task.deadlineAt ?? Infinity;
  const bd = b.task.deadlineAt ?? Infinity;
  if (ad !== bd) return ad - bd;
  const adef = a.targetDeficit?.deficitMin ?? 0;
  const bdef = b.targetDeficit?.deficitMin ?? 0;
  if (adef !== bdef) return bdef - adef;
  if (a.task.durationMin !== b.task.durationMin) return b.task.durationMin - a.task.durationMin;
  const ac = a.createdAt ?? 0;
  const bc = b.createdAt ?? 0;
  return ac - bc;
}