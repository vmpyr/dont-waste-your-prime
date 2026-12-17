// Regression: the Repeat chip must not fall back to "Doesn't repeat"
// for monthly/yearly/daily rules that carry no `rows`.
import { describe, expect, it } from 'vitest';
import type { RecurrenceRule } from '@prime/contracts';
import { compactRuleLabel } from './RecurrenceBuilder.tsx';

const t = (k: string): string => k;

function rule(freq: RecurrenceRule['freq'], extra: Partial<RecurrenceRule> = {}): RecurrenceRule {
  return {
    preset: 'advanced',
    freq,
    interval: 1,
    startsOn: '2026-12-16',
    ends: { type: 'never' },
    exceptions: [],
    ...extra,
  };
}

describe('compactRuleLabel', () => {
  it('labels daily rules', () => {
    expect(compactRuleLabel(rule('daily'), t)).toBe('details.daily');
  });

  it('labels monthly day rules with the day', () => {
    expect(compactRuleLabel(rule('monthly', { monthly: { mode: 'day', day: 15 } }), t)).toBe(
      'details.monthlyOnDay 15',
    );
  });

  it('labels monthly nth rules', () => {
    expect(compactRuleLabel(rule('monthly', { monthly: { mode: 'nth', nth: -1, weekday: 5 } }), t)).toBe(
      'routine.monthlyNth',
    );
  });

  it('labels yearly rules with month + day', () => {
    expect(compactRuleLabel(rule('yearly', { yearly: { month: 3, day: 29 } }), t)).toBe(
      'details.yearlyOn Mar 29',
    );
  });

  it('never returns "doesNotRepeat" for a real rule', () => {
    for (const freq of ['daily', 'weekly', 'monthly', 'yearly'] as const) {
      expect(compactRuleLabel(rule(freq), t)).not.toBe('details.doesNotRepeat');
    }
  });
});