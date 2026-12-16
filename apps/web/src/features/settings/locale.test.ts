import { describe, expect, it } from 'vitest';
import { hour12ToPatch, patchToHour12, patchToWeekStart, weekStartToPatch } from './locale.ts';

describe('Auto locale option', () => {
  it('maps Auto to null (browser locale) for hour12 and weekStart', () => {
    expect(hour12ToPatch('auto')).toEqual({ hour12: null });
    expect(weekStartToPatch('auto')).toEqual({ weekStart: null });
    expect(patchToHour12(null)).toBe('auto');
    expect(patchToWeekStart(null)).toBe('auto');
  });

  it('stores explicit choices and stops auto-detection', () => {
    expect(hour12ToPatch('hour12')).toEqual({ hour12: true });
    expect(hour12ToPatch('hour24')).toEqual({ hour12: false });
    expect(weekStartToPatch(5)).toEqual({ weekStart: 5 });
    expect(patchToHour12(true)).toBe('hour12');
    expect(patchToHour12(false)).toBe('hour24');
    expect(patchToWeekStart(1)).toBe(1);
  });
});
