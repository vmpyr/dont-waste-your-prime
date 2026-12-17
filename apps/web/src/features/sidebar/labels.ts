// Short row labels: weekday names, deadline chips and the overdue meta line.
// Weekday names come from the sidebar i18n namespace; instants are converted
// via Temporal (viewer timezone) so no hardcoded calendar strings leak in.
import type { TFunction } from 'i18next';
import type { EpochMs, LocalDate, TimeZone } from '@prime/contracts';
import { formatDayLabel, formatDuration, formatTime } from '@prime/core';
import { weekStartOf } from './backlog.ts';

export type TFunc = TFunction;

export function localDateOf(t: EpochMs, tz: TimeZone): LocalDate {
  return Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz).toPlainDate().toString();
}

/** 'Mon'…'Sun' from the sidebar namespace. */
export function weekdayName(date: LocalDate, t: TFunc): string {
  return t(`days.${Temporal.PlainDate.from(date).dayOfWeek}`);
}

/** Deadline chip: "Due Fri" (this week) / "Due Tue 22"; tone soon ≤24h, overdue past. */
export function deadlineInfo(
  deadlineAt: EpochMs,
  now: EpochMs,
  tz: TimeZone,
  weekStart: number,
  t: TFunc,
): { label: string; tone: 'soon' | 'overdue' | undefined } {
  const date = localDateOf(deadlineAt, tz);
  const today = localDateOf(now, tz);
  const d = Temporal.PlainDate.from(date);
  const sameWeek = weekStartOf(date, weekStart) === weekStartOf(today, weekStart);
  const label = sameWeek ? weekdayName(date, t) : `${weekdayName(date, t)} ${d.day}`;
  const daysLeft = (deadlineAt - now) / 86_400_000;
  const tone = daysLeft < 0 ? 'overdue' : daysLeft <= 1 ? 'soon' : undefined;
  return { label, tone };
}

/** "Tue 11:00 · 15m" / "Tue 9 11:00 · 15m" (other week) for a scheduled row. */
export function timeMeta(
  startAt: EpochMs | null,
  estimateMin: number,
  tz: TimeZone,
  hour12: boolean,
  weekStart: number,
  now: EpochMs,
  t: TFunc,
): string {
  if (startAt == null) return formatDuration(estimateMin);
  const date = localDateOf(startAt, tz);
  const sameWeek = weekStartOf(date, weekStart) === weekStartOf(localDateOf(now, tz), weekStart);
  const day = sameWeek ? weekdayName(date, t) : `${weekdayName(date, t)} ${Temporal.PlainDate.from(date).day}`;
  return `${day} ${formatTime(startAt, tz, hour12)} · ${formatDuration(estimateMin)}`;
}

/** "Wed 16 Dec" — full core day label (upcoming group sublabels). */
export function dayLabel(date: LocalDate): string {
  return formatDayLabel(date);
}
