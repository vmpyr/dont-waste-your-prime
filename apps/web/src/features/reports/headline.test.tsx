// Headline delta formatting: whole-point conversion, up/down/na direction and
// the pct helper used across the report sections.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DeltaLabel, headlineDeltaPts } from './sections/Headline.tsx';
import { deltaPts, pct } from './format.ts';

afterEach(cleanup);

import '../../i18n/index.ts';

describe('headline delta formatting', () => {
  it('converts 0..1 deltaPts fractions to whole points', () => {
    expect(headlineDeltaPts(0.14)).toBe(14);
    expect(headlineDeltaPts(-0.18)).toBe(-18);
    expect(headlineDeltaPts(0)).toBe(0);
    expect(headlineDeltaPts(null)).toBeNull();
  });

  it('computes list-row deltas between adjacent reports', () => {
    expect(deltaPts(0.78, 0.64)).toBe(14);
    expect(deltaPts(0.64, 0.82)).toBe(-18);
    expect(deltaPts(0.7, null)).toBeNull();
    expect(deltaPts(null, 0.5)).toBeNull();
  });

  it('formats percentages to whole numbers', () => {
    expect(pct(0.781)).toBe('78%');
    expect(pct(null)).toBe('—');
  });

  it('renders ▲/▼/— labels for positive, negative and absent deltas', () => {
    render(
      <>
        <DeltaLabel delta={14} />
        <DeltaLabel delta={-18} />
        <DeltaLabel delta={null} />
      </>,
    );
    expect(screen.getByText('▲ 14 pts')).toBeTruthy();
    expect(screen.getByText('▼ 18 pts')).toBeTruthy();
    expect(screen.getByText('—')).toBeTruthy();
  });
});