import type {
  Ends,
  LocalDate,
  RecurrencePreset,
  RecurrenceRule,
  Slot,
  Weekday,
} from '@prime/contracts';

export type PresetParams = {
  preset: RecurrencePreset;
  startsOn: LocalDate;
  ends: Ends;
  exceptions?: LocalDate[];
  slots?: Slot[];
  /** weekly */
  weekdays?: Weekday[];
  weeklyInterval?: number;
  /** every_n_days */
  everyDays?: number;
  /** monthly_day */
  day?: number;
  /** monthly_nth */
  nth?: 1 | 2 | 3 | 4 | -1;
  weekday?: Weekday;
  /** yearly */
  month?: number;
  yearDay?: number;
};

/**
 * Compile a UI preset into a normalized RecurrenceRule.
 * 'advanced' cannot be compiled from a preset.
 * Interval inputs are clamped to the contract's [1,366] range so generated
 * rules always pass RecurrenceRuleSchema.
 */
export function compilePreset(p: PresetParams): RecurrenceRule {
  const base = {
    preset: p.preset,
    startsOn: p.startsOn,
    ends: p.ends,
    exceptions: p.exceptions ?? [],
  };
  const clampInterval = (n: number | undefined): number => {
    if (n == null || !Number.isFinite(n)) return 1;
    return Math.min(366, Math.max(1, Math.trunc(n)));
  };

  switch (p.preset) {
    case 'daily':
      return { ...base, freq: 'daily', interval: 1, slots: p.slots ?? [] };
    case 'weekdays':
      return {
        ...base,
        freq: 'weekly',
        interval: 1,
        rows: [{ weekdays: [1, 2, 3, 4, 5], slots: p.slots ?? [] }],
      };
    case 'weekly':
      return {
        ...base,
        freq: 'weekly',
        interval: clampInterval(p.weeklyInterval),
        rows: [{ weekdays: p.weekdays ?? [1], slots: p.slots ?? [] }],
      };
    case 'every_n_days':
      return { ...base, freq: 'daily', interval: clampInterval(p.everyDays), slots: p.slots ?? [] };
    case 'monthly_day':
      return {
        ...base,
        freq: 'monthly',
        interval: 1,
        monthly: { mode: 'day', day: p.day ?? 1 },
        slots: p.slots ?? [],
      };
    case 'monthly_nth':
      return {
        ...base,
        freq: 'monthly',
        interval: 1,
        monthly: { mode: 'nth', nth: p.nth ?? 1, weekday: p.weekday ?? 1 },
        slots: p.slots ?? [],
      };
    case 'yearly':
      return {
        ...base,
        freq: 'yearly',
        interval: 1,
        yearly: { month: p.month ?? 1, day: p.yearDay ?? 1 },
        slots: p.slots ?? [],
      };
    case 'advanced':
      throw new Error('advanced preset cannot be compiled without an explicit rule');
  }
}
