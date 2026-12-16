import { describe, expect, it } from 'vitest';
import { resolveDeadlineForDate, resolveLocalDateTime } from './datetime.ts';
import { toLocal } from './helpers.ts';

describe('resolveLocalDateTime', () => {
  it('resolves a floating datetime in the given tz', () => {
    const t = resolveLocalDateTime('2026-12-16T14:00', 'Europe/Berlin');
    expect(toLocal(t, 'Europe/Berlin')).toEqual({ date: '2026-12-16', time: '14:00' });
  });

  it('resolves differently across tzs (floating)', () => {
    const t = resolveLocalDateTime('2026-12-16T14:00', 'America/New_York');
    expect(toLocal(t, 'America/New_York')).toEqual({ date: '2026-12-16', time: '14:00' });
    expect(toLocal(t, 'Europe/Berlin').time).toBe('20:00');
  });
});

describe('resolveDeadlineForDate', () => {
  it('is 23:59 of that calendar date', () => {
    const t = resolveDeadlineForDate('2026-12-16', 'Europe/Berlin');
    expect(toLocal(t, 'Europe/Berlin')).toEqual({ date: '2026-12-16', time: '23:59' });
  });
});