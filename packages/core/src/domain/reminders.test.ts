import { describe, expect, it } from 'vitest';
import type { ReminderRule } from '@prime/contracts';
import type { ReminderItemLike } from './reminders.ts';
import { applyQuietNight, effectiveRules, fireTimes, snoozeUntil } from './reminders.ts';
import { dayStartInstant, isNight, toInstant, toLocal } from '../time/index.ts';
import type { BoundarySettings } from '@prime/contracts';

const dayBoundary0800: BoundarySettings = {
  perWeekday: false,
  default: { start: '08:00', end: '00:00' },
  days: { 1: { start: '08:00', end: '00:00' }, 2: { start: '08:00', end: '00:00' }, 3: { start: '08:00', end: '00:00' }, 4: { start: '08:00', end: '00:00' }, 5: { start: '08:00', end: '00:00' }, 6: { start: '08:00', end: '00:00' }, 7: { start: '08:00', end: '00:00' } },
};

const ber = 'Europe/Berlin';
const s = { quietNight: true, dayBoundaries: dayBoundary0800 };

describe('effectiveRules', () => {
  const rule = (): ReminderRule => ({ id: 'r', anchor: 'start', offsetMin: 10, channels: 'all', allowAtNight: false });
  const settings = { defaultReminders: [rule()] };

  it('none → empty', () => {
    expect(effectiveRules({ remindersMode: 'none', reminders: [] }, { defaultReminders: [rule()] }, { defaultReminders: [rule()] }, settings)).toEqual([]);
  });

  it('custom → item.reminders', () => {
    const custom = [{ ...rule(), id: 'c1' }];
    expect(effectiveRules({ remindersMode: 'custom', reminders: custom }, { defaultReminders: [rule()] }, { defaultReminders: [rule()] }, settings)).toEqual(custom);
  });

  it('inherit prefers project, then space, then settings', () => {
    const p = { ...rule(), id: 'p' };
    const sp = { ...rule(), id: 'sp' };
    expect(effectiveRules({ remindersMode: 'inherit', reminders: [] }, { defaultReminders: [p] }, { defaultReminders: [sp] }, settings)).toEqual([p]);
    expect(effectiveRules({ remindersMode: 'inherit', reminders: [] }, { defaultReminders: [] }, { defaultReminders: [sp] }, settings)).toEqual([sp]);
    expect(effectiveRules({ remindersMode: 'inherit', reminders: [] }, undefined, undefined, settings)).toEqual(settings.defaultReminders);
  });
});

describe('fireTimes', () => {
  const startAt = toInstant('2026-12-16', '10:00', ber);
  const deadlineAt = toInstant('2026-12-16', '23:59', ber);
  const item: ReminderItemLike = {
    startAt,
    startDate: null,
    deadlineAt,
    deadlineAllDay: false,
    endAt: toInstant('2026-12-16', '11:00', ber),
  };

  it('timed start anchor fires offsetMin before start', () => {
    const r: ReminderRule = { id: 'r', anchor: 'start', offsetMin: 30, channels: 'all', allowAtNight: true };
    expect(fireTimes(item, r, s, ber)).toBe(startAt - 30 * 60000);
  });

  it('timed deadline anchor falls back to endAt', () => {
    const r: ReminderRule = { id: 'r', anchor: 'deadline', offsetMin: 15, channels: 'all', allowAtNight: true };
    expect(fireTimes(item, r, s, ber)).toBe(deadlineAt - 15 * 60000);
  });

  it('all-day anchor uses daysBefore + at', () => {
    const r: ReminderRule = { id: 'r', anchor: 'start', daysBefore: 1, at: '09:00', channels: 'all', allowAtNight: true };
    const allDay: ReminderItemLike = { ...item, startAt: null, startDate: '2026-12-16' };
    expect(fireTimes(allDay, r, s, ber)).toBe(toInstant('2026-12-15', '09:00', ber));
  });

  it('null when the anchor is missing', () => {
    const r: ReminderRule = { id: 'r', anchor: 'start', offsetMin: 30, channels: 'all', allowAtNight: true };
    expect(fireTimes({ ...item, startAt: null }, r, s, ber)).toBeNull();
  });
});

describe('applyQuietNight', () => {
  const rule = (allowAtNight: boolean): ReminderRule => ({ id: 'r', anchor: 'start', offsetMin: 10, channels: 'all', allowAtNight });

  it('defers night fires to next day start when quiet night + disallowed', () => {
    const night = toInstant('2026-12-16', '03:00', ber);
    expect(isNight(night, dayBoundary0800, ber)).toBe(true);
    const shifted = applyQuietNight(night, rule(false), s, ber);
    expect(toLocal(shifted, ber).date).toBe('2026-12-16'); // next logical day start
    expect(shifted).toBe(dayStartInstant('2026-12-16', dayBoundary0800, ber));
  });

  it('does not shift when allowAtNight or quiet night off', () => {
    const night = toInstant('2026-12-16', '03:00', ber);
    expect(applyQuietNight(night, rule(true), s, ber)).toBe(night);
    expect(applyQuietNight(night, rule(false), { quietNight: false, dayBoundaries: dayBoundary0800 }, ber)).toBe(night);
  });

  it('leaves day fires untouched', () => {
    const day = toInstant('2026-12-16', '12:00', ber);
    expect(applyQuietNight(day, rule(false), s, ber)).toBe(day);
  });
});

describe('snoozeUntil', () => {
  const now = toInstant('2026-12-16', '11:00', ber);
  it('10m / 1h add minutes', () => {
    expect(snoozeUntil('10m', now, s, ber)).toBe(now + 10 * 60000);
    expect(snoozeUntil('1h', now, s, ber)).toBe(now + 3600000);
  });
  it('tomorrow = next logical day start', () => {
    const next = snoozeUntil('tomorrow', now, s, ber);
    expect(toLocal(next, ber)).toEqual({ date: '2026-12-17', time: '08:00' });
  });
});