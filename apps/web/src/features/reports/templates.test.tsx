// Template aggregate renderers: every field type renders its aggregated value.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { TemplateAggregate } from '@prime/contracts';
import { Templates } from './sections/Templates.tsx';

afterEach(cleanup);

import '../../i18n/index.ts';

const ALL_TYPES: TemplateAggregate[] = [
  { fieldId: 'f-text', label: 'Chapters', type: 'text', values: ['4.2', '4.3', '5.1'] },
  { fieldId: 'f-long', label: 'Key takeaways', type: 'long_text', count: 3 },
  { fieldId: 'f-number', label: 'Problems solved', type: 'number', sum: 86, avg: 28.7, unit: null },
  { fieldId: 'f-select', label: 'Pace', type: 'select', counts: [{ value: 'steady', count: 5 }, { value: 'rushed', count: 2 }] },
  { fieldId: 'f-multi', label: 'Topics', type: 'multi_select', counts: [{ value: 'integrals', count: 4 }] },
  { fieldId: 'f-check', label: 'Practiced', type: 'checkbox', trueCount: 6, total: 7 },
  { fieldId: 'f-rating', label: 'Difficulty', type: 'rating', avg: 3.4 },
  { fieldId: 'f-duration', label: 'Deep work', type: 'duration', sumMin: 260 },
];

describe('Template aggregate renderers', () => {
  it('renders each field type with its aggregated value', () => {
    render(<Templates templates={ALL_TYPES} />);

    expect(screen.getByText('Chapters')).toBeTruthy();
    expect(screen.getByText('4.2 · 4.3 · 5.1')).toBeTruthy();
    expect(screen.getByText('3 notes')).toBeTruthy();
    expect(screen.getByText('Σ 86')).toBeTruthy();
    expect(screen.getByText('avg 28.7')).toBeTruthy();
    expect(screen.getByText('steady')).toBeTruthy();
    expect(screen.getByText('integrals')).toBeTruthy();
    expect(screen.getByText('6/7')).toBeTruthy();
    expect(screen.getByText(/3\.4/)).toBeTruthy();
    expect(screen.getByText('4h 20m')).toBeTruthy();
  });

  it('shows an empty note when there are no aggregates', () => {
    render(<Templates templates={[]} />);
    expect(screen.getByText(/nothing to aggregate/)).toBeTruthy();
  });

  it('renders nothing for a long_text aggregate with zero notes', () => {
    render(<Templates templates={[{ fieldId: 'f-long', label: 'Notes', type: 'long_text', count: 0 }]} />);
    expect(screen.getByText('0 notes')).toBeTruthy();
  });
});