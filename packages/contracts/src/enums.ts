import { z } from 'zod';

export const TASK_STATUSES = ['unscheduled', 'scheduled', 'in_progress', 'done', 'skipped'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TaskStatusSchema = z.enum(TASK_STATUSES);

export const EARLY_REASONS = ['productive', 'overestimated', 'cut_short'] as const;
export const LATE_REASONS = ['underestimated', 'distracted', 'scope_grew'] as const;
export const REFLECTION_REASONS = [...EARLY_REASONS, ...LATE_REASONS] as const;
export type ReflectionReason = (typeof REFLECTION_REASONS)[number];
export const ReflectionReasonSchema = z.enum(REFLECTION_REASONS);

export const SKIP_REASONS = ['no_time', 'deprioritized', 'forgot', 'not_needed', 'no_reason'] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];
export const SkipReasonSchema = z.enum(SKIP_REASONS);

export const REFLECTION_KINDS = ['early', 'late'] as const;
export type ReflectionKind = (typeof REFLECTION_KINDS)[number];
export const ReflectionKindSchema = z.enum(REFLECTION_KINDS);

export const REMINDERS_MODES = ['inherit', 'custom', 'none'] as const;
export type RemindersMode = (typeof REMINDERS_MODES)[number];
export const RemindersModeSchema = z.enum(REMINDERS_MODES);

export const SPACE_KINDS = ['calendar', 'goal'] as const;
export type SpaceKind = (typeof SPACE_KINDS)[number];
export const SpaceKindSchema = z.enum(SPACE_KINDS);

export const ROLES = ['admin', 'user'] as const;
export type Role = (typeof ROLES)[number];
export const RoleSchema = z.enum(ROLES);

export const USER_STATUSES = ['active', 'disabled', 'pending_deletion'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];
export const UserStatusSchema = z.enum(USER_STATUSES);

export const REGISTRATION_MODES = ['invite', 'open', 'closed'] as const;
export type RegistrationMode = (typeof REGISTRATION_MODES)[number];
export const RegistrationModeSchema = z.enum(REGISTRATION_MODES);

export const TOKEN_SCOPES = ['read', 'rw'] as const;
export type TokenScope = (typeof TOKEN_SCOPES)[number];
export const TokenScopeSchema = z.enum(TOKEN_SCOPES);

export const CHANNEL_KINDS = ['webpush', 'ntfy', 'gotify'] as const;
export type ChannelKind = (typeof CHANNEL_KINDS)[number];
export const ChannelKindSchema = z.enum(CHANNEL_KINDS);

export const BLOCK_KINDS = ['explicit', 'learned'] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];
export const BlockKindSchema = z.enum(BLOCK_KINDS);

export const BLOCK_SOURCES = ['manual', 'history', 'rejection'] as const;
export type BlockSource = (typeof BLOCK_SOURCES)[number];
export const BlockSourceSchema = z.enum(BLOCK_SOURCES);

export const ACTIVITY_KINDS = [
  'created',
  'scheduled',
  'rescheduled',
  'unscheduled',
  'started',
  'completed',
  'skipped',
  'reopened',
  'reflection_edited',
  'auto_skipped',
  'edited',
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export const ActivityKindSchema = z.enum(ACTIVITY_KINDS);

export const TIME_ENTRY_SOURCES = ['timer', 'manual'] as const;
export type TimeEntrySource = (typeof TIME_ENTRY_SOURCES)[number];
export const TimeEntrySourceSchema = z.enum(TIME_ENTRY_SOURCES);

export const NOTIFICATION_KINDS = ['reminder', 'system'] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
export const NotificationKindSchema = z.enum(NOTIFICATION_KINDS);

export const REMINDER_STATUSES = ['pending', 'sent', 'cancelled'] as const;
export type ReminderStatus = (typeof REMINDER_STATUSES)[number];
export const ReminderStatusSchema = z.enum(REMINDER_STATUSES);

export const SINCE_LABELS = ['turns', 'anniversary'] as const;
export type SinceLabel = (typeof SINCE_LABELS)[number];
export const SinceLabelSchema = z.enum(SINCE_LABELS);

export const SCOPES = ['this', 'following', 'all'] as const;
export type Scope = (typeof SCOPES)[number];
export const ScopeSchema = z.enum(SCOPES);

export const QUALITIES = ['best', 'good', 'ok', 'poor'] as const;
export type Quality = (typeof QUALITIES)[number];
export const QualitySchema = z.enum(QUALITIES);

// Suggestion reason chips.
export const REASON_CODES = [
  'before_deadline',
  'target_deficit',
  'preferred_window',
  'productive_time',
  'near_break',
  'fits_gap',
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];
export const ReasonCodeSchema = z.enum(REASON_CODES);

export const UNFIT_REASONS = ['no_slot_before_deadline', 'no_free_slot', 'too_long'] as const;
export type UnfitReason = (typeof UNFIT_REASONS)[number];
export const UnfitReasonSchema = z.enum(UNFIT_REASONS);

export const SNOOZE_PRESETS = ['10m', '1h', 'tomorrow'] as const;
export type SnoozePreset = (typeof SNOOZE_PRESETS)[number];
export const SnoozePresetSchema = z.enum(SNOOZE_PRESETS);

// Signed notification action tokens.
export const NOTIFY_ACTIONS = ['snooze_10m', 'snooze_1h', 'snooze_tomorrow', 'start_timer'] as const;
export type NotifyAction = (typeof NOTIFY_ACTIONS)[number];
export const NotifyActionSchema = z.enum(NOTIFY_ACTIONS);

// Weekly-report insight codes.
export const INSIGHT_CODES = [
  'underestimate',
  'overestimate',
  'top_skip_reason',
  'target_gap',
  'routine_drop',
  'best_hours',
  'completion_change',
] as const;
export type InsightCode = (typeof INSIGHT_CODES)[number];
export const InsightCodeSchema = z.enum(INSIGHT_CODES);

// Query-key roots invalidated by SSE.
export const QUERY_KEY_ROOTS = [
  'calendar',
  'tasks',
  'upcoming',
  'task',
  'event',
  'routine',
  'routines',
  'spaces',
  'settings',
  'targets',
  'timer',
  'notifications',
  'reports',
  'report',
  'blocks',
  'channels',
  'tokens',
  'admin',
] as const;
export type QueryKeyRoot = (typeof QUERY_KEY_ROOTS)[number];
export const QueryKeyRootSchema = z.enum(QUERY_KEY_ROOTS);
