// Drag floating-label suffix: quality of the hovered band + top reason chip.
import { beforeEach, describe, expect, it } from 'vitest';
import type { ReasonChip } from '@prime/contracts';
import { dragLabelSuffix, useDragHints } from './dragHints.ts';

const MIN = 60_000;

beforeEach(() => {
  useDragHints.getState().reset();
});

describe('dragLabelSuffix', () => {
  it('returns the quality and top reason at the hover position', () => {
    const reasons: ReasonChip[] = [{ code: 'before_deadline', params: { day: 'Fri' } }];
    useDragHints.getState().setResult(
      [
        { from: 8 * 60 * MIN, to: 10 * 60 * MIN, quality: 'good' },
        { from: 10 * 60 * MIN, to: 12 * 60 * MIN, quality: 'poor' },
      ],
      reasons,
    );
    expect(dragLabelSuffix(9 * 60 * MIN)).toBe('Good · Before deadline Fri');
    expect(dragLabelSuffix(11 * 60 * MIN)).toBe('Poor · Before deadline Fri');
  });

  it('renders quality alone when there is no reason chip', () => {
    useDragHints.getState().setResult(
      [{ from: 0, to: 60 * MIN, quality: 'blocked', label: 'Night' }],
      [],
    );
    expect(dragLabelSuffix(30 * MIN)).toBe('Blocked');
  });

  it('returns null before the worker is ready', () => {
    useDragHints.getState().setStatus('loading');
    expect(dragLabelSuffix(0)).toBeNull();
  });

  it('returns null outside any band', () => {
    useDragHints.getState().setResult(
      [{ from: 0, to: 60 * MIN, quality: 'ok' }],
      [],
    );
    expect(dragLabelSuffix(2 * 60 * MIN)).toBeNull();
  });
});
