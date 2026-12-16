// Insight copy rendering: every code produces a sentence with its params, and
// the "based on" footnote handles plurals + string basedOn values.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Insight } from '@prime/contracts';
import { Insights } from './sections/Insights.tsx';

afterEach(cleanup);

// Initializes the global i18next instance with the en resources.
import '../../i18n/index.ts';

describe('Insights copy rendering', () => {
  it('renders every insight code with formatted params', () => {
    const insights: Insight[] = [
      { code: 'underestimate', params: { space: 'Physics' }, basedOn: 9 },
      { code: 'overestimate', params: { space: 'Chemistry' }, basedOn: 6 },
      { code: 'top_skip_reason', params: { reason: 'no_time' }, basedOn: 4 },
      { code: 'target_gap', params: { space: 'Fitness', actual: 180, target: 240, pct: 75 }, basedOn: 'Fitness' },
      { code: 'routine_drop', params: { routine: 'Morning run' }, basedOn: 4 },
      { code: 'best_hours', params: { hourStart: 9 }, basedOn: 12 },
      { code: 'completion_change', params: { delta: 14 }, basedOn: 0.14 },
    ];

    render(<Insights insights={insights} />);

    expect(screen.getByText('You tend to underestimate "Physics" tasks.')).toBeTruthy();
    expect(screen.getByText('You tend to overestimate "Chemistry" tasks.')).toBeTruthy();
    expect(screen.getByText('You often skip tasks because of "No time".')).toBeTruthy();
    expect(screen.getByText('You spent 75% of your "Fitness" target (3h of 4h).')).toBeTruthy();
    expect(screen.getByText('Adherence to "Morning run" dropped sharply this week.')).toBeTruthy();
    expect(screen.getByText('Your most productive 2-hour window starts around 9:00.')).toBeTruthy();
    expect(screen.getByText('Your completion rate moved +14 points vs last week.')).toBeTruthy();
  });

  it('footnotes use plural "tasks" for numeric basedOn and value for string basedOn', () => {
    render(
      <Insights
        insights={[
          { code: 'best_hours', params: { hourStart: 9 }, basedOn: 1 },
          { code: 'routine_drop', params: { routine: 'X' }, basedOn: 12 },
          { code: 'target_gap', params: { space: 'Fitness', actual: 180, target: 240, pct: 75 }, basedOn: 'Fitness' },
        ]}
      />,
    );
    expect(screen.getByText('based on 1 task')).toBeTruthy();
    expect(screen.getByText('based on 12 tasks')).toBeTruthy();
    expect(screen.getByText('based on Fitness')).toBeTruthy();
  });

  it('renders nothing when there are no insights', () => {
    render(<Insights insights={[]} />);
    expect(screen.queryByText('Insights')).toBeNull();
  });
});