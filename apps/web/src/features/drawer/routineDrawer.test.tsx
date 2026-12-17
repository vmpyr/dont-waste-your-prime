// Routine drawer regression tests: quick-add draft weekdays survive into the
// editor, weekly-weekday toggles keep the time slots, monthly/yearly presets
// show no weekday errors, the freq select uses contract values, and invisible
// flexible windows block creation visibly.
import 'fake-indexeddb/auto';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type FlexibleRule, type MeResponse, type RecurrenceRule, type RoutineDraft, type SpaceDTO, type Weekday } from '@prime/contracts';
import '../../i18n/index.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import { useDrawerFeature } from './state.ts';
import { openScopeDialog } from './entries.ts';
import { RoutineDrawer } from './RoutineDrawer.tsx';
import { ScopeDialog } from './ScopeDialog.tsx';
import { FlexibleEditor } from './FlexibleEditor.tsx';

const SPACE: SpaceDTO = {
  id: 'sp-exam',
  kind: 'goal',
  name: 'Competitive Exam',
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
};

const ME = {
  user: { id: 'u-1', name: 'Maya', email: 'maya@test', role: 'owner' },
  settings: { ...DEFAULT_SETTINGS, timezone: 'Europe/Berlin' },
} as unknown as MeResponse;

function client(): QueryClient {
  const c = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
  c.setQueryData(['me'], ME);
  c.setQueryData(queryKeys.spaces(), [SPACE]);
  c.setQueryData(queryKeys.routines(), []);
  return c;
}

function draftWith(preset: RecurrenceRule): RoutineDraft {
  return {
    spaceId: SPACE.id,
    title: 'Gym',
    mode: 'fixed',
    estimateMin: 60,
    priority: 3,
    schedule: [{ effectiveFrom: '2026-12-16', mode: 'fixed', rule: preset }],
  };
}

function weeklyRule(weekdays: Weekday[], slots = [] as { start: string; end: string }[]): RecurrenceRule {
  return { preset: 'weekly', freq: 'weekly', interval: 1, rows: [{ weekdays, slots }], startsOn: '2026-12-16', ends: { type: 'never' }, exceptions: [] };
}

function renderRoutine(draft: RoutineDraft): void {
  useDrawerFeature.getState().setNewRoutineDraft(draft);
  render(
    <QueryClientProvider client={client()}>
      <RoutineDrawer id="new" onClose={() => {}} />
    </QueryClientProvider>,
  );
}

/** First weekday-chip group in the DOM (the weekly preset header). */
function chips(): HTMLElement[] {
  return Array.from(document.querySelectorAll('.dr-wdchips')).map((el) => el as HTMLElement);
}

afterEach(() => {
  cleanup();
  useDrawerFeature.setState({ newRoutineDraft: null, scope: null });
});

beforeEach(() => {
  // Keep the outbox from auto-flushing during tests.
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
});

describe('RoutineDrawer quick-add draft', () => {
  it('keeps the parsed weekdays instead of falling back to the default rule', async () => {
    renderRoutine(draftWith(weeklyRule([1, 3])));
    const first = chips()[0] as HTMLElement;
    const pressed = Array.from(first.querySelectorAll('button')).map((b) => b.getAttribute('aria-pressed'));
    // Mon + Wed on, the rest off — not "only today's weekday".
    expect(pressed).toEqual(['true', 'false', 'true', 'false', 'false', 'false', 'false']);
  });

  it('keeps the time slots when toggling weekdays on a weekly preset', async () => {
    renderRoutine(draftWith(weeklyRule([1], [{ start: '09:00', end: '10:00' }])));
    const first = chips()[0] as HTMLElement;
    const button = Array.from(first.querySelectorAll('button')).find((b) => b.textContent === 'W');
    expect(button).toBeTruthy();
    if (button) await userEvent.click(button);
    const times = screen.getAllByDisplayValue(/^09:00$|^10:00$/);
    expect(times.length).toBe(2);
  });
});

describe('RoutineDrawer monthly/yearly presets', () => {
  it('monthly (day) shows no "pick a weekday" error yet keeps its slot', () => {
    renderRoutine(
      draftWith({
        preset: 'monthly_day',
        freq: 'monthly',
        interval: 1,
        monthly: { mode: 'day', day: 17 },
        slots: [{ start: '10:00', end: '11:00' }],
        startsOn: '2026-12-16',
        ends: { type: 'never' },
        exceptions: [],
      }),
    );
    expect(screen.queryByText('Pick at least one weekday for this rule.')).toBeNull();
    expect(screen.getAllByDisplayValue(/^10:00$|^11:00$/).length).toBe(2);
  });

  it('yearly shows no "pick a weekday" error', () => {
    renderRoutine(
      draftWith({
        preset: 'yearly',
        freq: 'yearly',
        interval: 1,
        yearly: { month: 6, day: 1 },
        slots: [{ start: '10:00', end: '11:00' }],
        startsOn: '2026-12-16',
        ends: { type: 'never' },
        exceptions: [],
      }),
    );
    expect(screen.queryByText('Pick at least one weekday for this rule.')).toBeNull();
  });
});

describe('RoutineDrawer repeat-every select', () => {
  it('uses the contract freq values', () => {
    renderRoutine(draftWith(weeklyRule([1])));
    const repeatField = Array.from(document.querySelectorAll('.field')).find(
      (f) => f.querySelector('.field__label')?.textContent === 'Repeat every',
    );
    const options = Array.from((repeatField as HTMLElement | undefined)?.querySelectorAll('select option') ?? []).map(
      (o) => (o as HTMLOptionElement).value,
    );
    expect(options).toEqual(['daily', 'weekly', 'monthly', 'yearly']);
  });
});

describe('ScopeDialog copy', () => {
  it('does not duplicate the "This and following" title when no date is known', () => {
    openScopeDialog({ title: 'Change recurring task', itemLabel: 'Task · Wed 16:00', variant: 'edit', onApply: () => {} });
    render(
      <QueryClientProvider client={client()}>
        <ScopeDialog />
      </QueryClientProvider>,
    );
    expect(screen.getAllByText('This and following').length).toBe(1);
    expect(screen.getByText('Applies from this occurrence onward. Earlier occurrences stay as they are.')).toBeTruthy();
  });
});

describe('FlexibleEditor windows', () => {
  it('marks an empty-weekday window as required instead of "optional"', () => {
    const rule: FlexibleRule = {
      count: 3,
      period: 'week',
      durationMin: 45,
      windows: [{ weekdays: [] as Weekday[], start: '09:00', end: '12:00' }],
      minGapDays: 1,
      startsOn: '2026-12-16',
      ends: { type: 'never' },
    };
    render(
      <QueryClientProvider client={client()}>
        <FlexibleEditor value={rule} onChange={() => {}} />
      </QueryClientProvider>,
    );
    expect(screen.queryByText('optional')).toBeNull();
    expect(screen.getByText('Pick at least one weekday for this rule.')).toBeTruthy();
  });
});