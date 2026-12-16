import { describe, expect, it } from 'vitest';
import { formatDayLabel, formatDuration, formatLocalTime, formatRange, formatRelative, formatTime, ordinal, parseDuration } from './index.ts';
import { toInstant } from '../time/helpers.ts';

const ber = 'Europe/Berlin';

describe('formatTime / formatRange', () => {
  it('formats 24h', () => {
    const t = toInstant('2026-12-16', '14:05', ber);
    expect(formatTime(t, ber)).toBe('14:05');
  });

  it('formats hour12', () => {
    expect(formatTime(toInstant('2026-12-16', '14:05', ber), ber, true)).toBe('2:05 PM');
    expect(formatTime(toInstant('2026-12-16', '00:30', ber), ber, true)).toBe('12:30 AM');
  });

  it('formatRange uses en dash', () => {
    const a = toInstant('2026-12-16', '14:00', ber);
    const b = toInstant('2026-12-16', '15:00', ber);
    expect(formatRange(a, b, ber)).toBe('14:00\u201315:00');
  });
});

describe('formatDuration / parseDuration', () => {
  it('formatDuration', () => {
    expect(formatDuration(45)).toBe('45m');
    expect(formatDuration(90)).toBe('1h 30m');
    expect(formatDuration(120)).toBe('2h');
    expect(formatDuration(0)).toBe('0m');
  });

  it('parseDuration accepts every documented form', () => {
    expect(parseDuration('90')).toBe(90);
    expect(parseDuration('1.5h')).toBe(90);
    expect(parseDuration('1h30m')).toBe(90);
    expect(parseDuration('1h 30m')).toBe(90);
    expect(parseDuration('45m')).toBe(45);
    expect(parseDuration('2h')).toBe(120);
  });

  it('parseDuration rejects garbage', () => {
    expect(parseDuration('abc')).toBeNull();
    expect(parseDuration('1h 30m extra')).toBeNull();
    expect(parseDuration('')).toBeNull();
    expect(parseDuration('1.5')).toBeNull();
  });
});

describe('formatDayLabel / formatLocalTime / ordinal', () => {
  it('formatDayLabel', () => {
    expect(formatDayLabel('2026-12-16')).toBe('Wed 16 Dec');
  });

  it('formatLocalTime', () => {
    expect(formatLocalTime('14:00')).toBe('14:00');
    expect(formatLocalTime('14:00', true)).toBe('2:00 PM');
    expect(formatLocalTime('00:05', true)).toBe('12:05 AM');
  });

  it('ordinal', () => {
    expect(ordinal(1)).toBe('1st');
    expect(ordinal(2)).toBe('2nd');
    expect(ordinal(3)).toBe('3rd');
    expect(ordinal(4)).toBe('4th');
    expect(ordinal(11)).toBe('11th');
    expect(ordinal(12)).toBe('12th');
    expect(ordinal(13)).toBe('13th');
    expect(ordinal(21)).toBe('21st');
    expect(ordinal(22)).toBe('22nd');
    expect(ordinal(23)).toBe('23rd');
  });
});

describe('formatRelative', () => {
  const now = toInstant('2026-12-16', '12:00', ber);

  it('same-day future within the hour → countdown', () => {
    expect(formatRelative(toInstant('2026-12-16', '12:05', ber), now, ber)).toBe('in 5m');
    expect(formatRelative(toInstant('2026-12-16', '13:00', ber), now, ber)).toBe('in 1h');
    expect(formatRelative(toInstant('2026-12-16', '12:00', ber), now, ber)).toBe('now');
  });

  it('same-day past → time', () => {
    expect(formatRelative(toInstant('2026-12-16', '11:00', ber), now, ber)).toBe('11:00');
  });

  it('beyond a day → day label + time', () => {
    expect(formatRelative(toInstant('2026-12-18', '11:00', ber), now, ber)).toBe('Fri 18 Dec 11:00');
  });
});