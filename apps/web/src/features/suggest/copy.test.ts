// Reason-chip and unfit-reason copy rendering.
import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import type { ReasonChip } from '@prime/contracts';
import { dragAnnotatorText, renderReasonChip, unfitReasonCopy } from './copy.ts';

const COPY: Record<string, string> = {
  'reason.before_deadline': 'Before deadline {{day}}',
  'reason.target_deficit': '{{name}} −{{hours}} vs target',
  'reason.preferred_window': 'Preferred window',
  'reason.productive_time': 'Your productive hours',
  'reason.near_break': 'Near learned break',
  'reason.fits_gap': 'Fits between items',
  'unfit.no_slot_before_deadline': 'No slot before the deadline',
  'unfit.no_free_slot': 'No free slot',
  'unfit.too_long': 'No single free span is long enough',
  'drag.quality.good': 'Good',
  'drag.quality.blocked': 'Blocked',
};

/** Minimal i18next-shaped interpolator for the en copy. */
function t(key: string, opts?: Record<string, unknown>): string {
  let out = COPY[key] ?? key;
  for (const [k, v] of Object.entries(opts ?? {})) out = out.replaceAll(`{{${k}}}`, String(v));
  return out;
}

const tf = t as unknown as TFunction;

const chip = (code: ReasonChip['code'], params: Record<string, string | number> = {}): ReasonChip => ({ code, params });

describe('renderReasonChip', () => {
  it('renders the deadline chip with the weekday param', () => {
    expect(renderReasonChip(chip('before_deadline', { day: 'Fri' }), tf)).toBe('Before deadline Fri');
  });

  it('renders the target deficit with a formatted duration', () => {
    expect(renderReasonChip(chip('target_deficit', { name: 'Exam', deficitMin: 360 }), tf)).toBe('Exam −6h vs target');
  });

  it('renders the static chips', () => {
    expect(renderReasonChip(chip('preferred_window'), tf)).toBe('Preferred window');
    expect(renderReasonChip(chip('productive_time'), tf)).toBe('Your productive hours');
    expect(renderReasonChip(chip('near_break'), tf)).toBe('Near learned break');
    expect(renderReasonChip(chip('fits_gap'), tf)).toBe('Fits between items');
  });
});

describe('unfitReasonCopy', () => {
  it('renders every unfit reason', () => {
    expect(unfitReasonCopy('no_slot_before_deadline', tf)).toBe('No slot before the deadline');
    expect(unfitReasonCopy('no_free_slot', tf)).toBe('No free slot');
    expect(unfitReasonCopy('too_long', tf)).toBe('No single free span is long enough');
  });
});

describe('dragAnnotatorText', () => {
  it('appends quality and the top reason to the drag label', () => {
    expect(dragAnnotatorText('good', chip('before_deadline', { day: 'Fri' }), tf)).toBe('Good · Before deadline Fri');
  });

  it('renders quality alone when there is no reason', () => {
    expect(dragAnnotatorText('blocked', null, tf)).toBe('Blocked');
  });
});
