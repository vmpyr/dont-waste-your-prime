import type {
  BoundarySettings,
  EpochMs,
  LocalDate,
  ReminderRule,
  SnoozePreset,
  TimeZone,
} from '@prime/contracts';
import { addDays, dayStartInstant, isNight, logicalDayOf, toInstant, toLocal } from '../time/index.ts';

export type ReminderItemLike = {
  startAt: EpochMs | null;
  startDate: LocalDate | null;
  deadlineAt: EpochMs | null;
  deadlineAllDay: boolean;
  endAt: EpochMs | null;
};

export type ReminderModeItem = {
  remindersMode: 'inherit' | 'custom' | 'none';
  reminders: ReminderRule[];
};

export type ReminderDefaultsSource = { defaultReminders: ReminderRule[] };

export type ReminderSettingsLike = {
  quietNight: boolean;
  dayBoundaries: BoundarySettings;
};

/** Resolve the effective reminder rules for an item. */
export function effectiveRules(
  item: ReminderModeItem,
  project: ReminderDefaultsSource | null | undefined,
  space: ReminderDefaultsSource | undefined,
  settings: ReminderDefaultsSource,
): ReminderRule[] {
  if (item.remindersMode === 'none') return [];
  if (item.remindersMode === 'custom') return item.reminders;
  if (project && project.defaultReminders.length > 0) return project.defaultReminders;
  if (space && space.defaultReminders.length > 0) return space.defaultReminders;
  return settings.defaultReminders;
}

/** Fire instant for a rule; null if the anchor is missing. */
export function fireTimes(item: ReminderItemLike, rule: ReminderRule, _s: ReminderSettingsLike, tz: TimeZone): EpochMs | null {
  if (rule.offsetMin != null) {
    const anchor = rule.anchor === 'start' ? item.startAt : item.deadlineAt ?? item.endAt ?? null;
    if (anchor == null) return null;
    return anchor - rule.offsetMin * 60000;
  }
  const anchorDate =
    rule.anchor === 'start' ? item.startDate : item.deadlineAt != null ? toLocal(item.deadlineAt, tz).date : null;
  if (anchorDate == null) return null;
  const day = addDays(anchorDate, -(rule.daysBefore ?? 0));
  return toInstant(day, rule.at ?? '09:00', tz);
}

/** Defer to next day start when a quiet-night rule would fire at night. */
export function applyQuietNight(t: EpochMs, rule: ReminderRule, s: ReminderSettingsLike, tz: TimeZone): EpochMs {
  if (s.quietNight && !rule.allowAtNight && isNight(t, s.dayBoundaries, tz)) {
    const d = toLocal(t, tz).date;
    const todayWake = dayStartInstant(d, s.dayBoundaries, tz);
    return t < todayWake ? todayWake : dayStartInstant(addDays(d, 1), s.dayBoundaries, tz);
  }
  return t;
}

/** 'tomorrow' = day start of the next logical day. */
export function snoozeUntil(preset: SnoozePreset, now: EpochMs, s: ReminderSettingsLike, tz: TimeZone): EpochMs {
  if (preset === '10m') return now + 10 * 60000;
  if (preset === '1h') return now + 3600000;
  const d = logicalDayOf(now, s.dayBoundaries, tz);
  return dayStartInstant(addDays(d, 1), s.dayBoundaries, tz);
}