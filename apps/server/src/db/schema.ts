import type { Generated } from 'kysely';

/*
 * Kysely Database interface — one entry per table.
 * Storage types: text / integer (bool as 0|1) / bigint (instants) / real.
 * Booleans and JSON columns are kept in their raw storage form here; repos
 * map them to boolean / parsed+validated values.
 */

export interface InstanceKvTable {
  key: string;
  value: string;
}

export interface UsersTable {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: 'admin' | 'user';
  status: 'active' | 'disabled' | 'pending_deletion';
  deletion_requested_at: number | null;
  avatar_color: string;
  created_at: number;
  last_active_at: number | null;
  /** Indexed mirror of `settings.icsAllToken`; the feed lookup column. */
  ics_all_token: string | null;
}

export interface AuthThrottleTable {
  key: string;
  failures: number;
  next_allowed_at: number;
  updated_at: number;
}

export interface SessionsTable {
  id: string;
  user_id: string;
  created_at: number;
  expires_at: number;
  last_seen_at: number;
  user_agent: string | null;
}

export interface InvitesTable {
  id: string;
  token_hash: string;
  created_by: string;
  expires_at: number | null;
  used_at: number | null;
  used_by: string | null;
  revoked_at: number | null;
  created_at: number;
}

export interface PasswordResetsTable {
  id: string;
  user_id: string;
  token_hash: string;
  created_by: string | null;
  expires_at: number;
  used_at: number | null;
  created_at: number;
}

export interface ApiTokensTable {
  id: string;
  user_id: string;
  name: string;
  scope: 'read' | 'rw';
  token_hash: string;
  prefix: string;
  created_at: number;
  last_used_at: number | null;
  revoked_at: number | null;
}

export interface UserSettingsTable {
  user_id: string;
  data: string;
  updated_at: number;
  version: number;
}

export interface SpacesTable {
  id: string;
  user_id: string;
  kind: 'calendar' | 'goal';
  name: string;
  color: string;
  icon: string;
  visible: number;
  archived_at: number | null;
  sort_order: number;
  weekly_target_min: number | null;
  default_reminders: string;
  ics_token: string | null;
  created_at: number;
  updated_at: number;
  version: Generated<number>;
  deleted_at: number | null;
}

export interface ProjectsTable {
  id: string;
  user_id: string;
  space_id: string;
  name: string;
  color: string;
  visible: number;
  archived_at: number | null;
  sort_order: number;
  weekly_target_min: number | null;
  default_reminders: string;
  created_at: number;
  updated_at: number;
  version: Generated<number>;
  deleted_at: number | null;
}

export interface TasksTable {
  id: string;
  user_id: string;
  space_id: string;
  project_id: string | null;
  title: string;
  notes_md: string;
  template_values: string;
  estimate_min: number;
  start_at: number | null;
  end_at: number | null;
  deadline_at: number | null;
  deadline_all_day: number;
  priority: number;
  status: 'unscheduled' | 'scheduled' | 'in_progress' | 'done' | 'skipped';
  status_before_close: string | null;
  reminders_mode: 'inherit' | 'custom' | 'none';
  reminders: string;
  routine_id: string | null;
  occurrence_date: string | null;
  occurrence_slot: number | null;
  slot_start: string | null;
  slot_end: string | null;
  period_key: string | null;
  detached: number;
  actual_start_at: number | null;
  finished_at: number | null;
  actual_duration_min: number | null;
  reflection_reason: string | null;
  reflection_text: string | null;
  auto_skipped: number;
  logged: number;
  completed_at: number | null;
  created_at: number;
  updated_at: number;
  version: Generated<number>;
  deleted_at: number | null;
}

export interface TaskActivityTable {
  id: string;
  user_id: string;
  task_id: string;
  at: number;
  kind: string;
  data: string | null;
}

export interface TimeEntriesTable {
  id: string;
  user_id: string;
  task_id: string;
  start_at: number;
  end_at: number | null;
  source: 'timer' | 'manual';
  created_at: number;
  updated_at: number;
  version: Generated<number>;
  deleted_at: number | null;
}

export interface EventsTable {
  id: string;
  user_id: string;
  space_id: string;
  project_id: string | null;
  title: string;
  notes_md: string;
  all_day: number;
  floating: number;
  busy: number;
  tz: string;
  start_at: number | null;
  end_at: number | null;
  start_local: string | null;
  end_local: string | null;
  start_date: string | null;
  end_date: string | null;
  recurrence: string | null;
  since_year: number | null;
  since_label: 'turns' | 'anniversary' | null;
  reminders_mode: 'inherit' | 'custom' | 'none';
  reminders: string;
  ics_uid: string | null;
  series_parent_id: string | null;
  created_at: number;
  updated_at: number;
  version: Generated<number>;
  deleted_at: number | null;
}

export interface EventOverridesTable {
  id: string;
  user_id: string;
  event_id: string;
  occurrence_key: string;
  cancelled: number;
  patch: string;
  created_at: number;
  updated_at: number;
  version: Generated<number>;
  deleted_at: number | null;
}

export interface RoutinesTable {
  id: string;
  user_id: string;
  space_id: string;
  project_id: string | null;
  title: string;
  mode: 'fixed' | 'flexible';
  schedule: string;
  estimate_min: number;
  priority: number;
  reminders_mode: 'inherit' | 'custom' | 'none';
  reminders: string;
  note_template: string;
  default_notes_md: string;
  archived_at: number | null;
  materialized_through: string | null;
  created_at: number;
  updated_at: number;
  version: Generated<number>;
  deleted_at: number | null;
}

export interface BlocksTable {
  id: string;
  user_id: string;
  kind: 'explicit' | 'learned';
  name: string;
  weekdays: string;
  start: string;
  end: string;
  confidence: number | null;
  source: 'manual' | 'history' | 'rejection';
  suppressed: number;
  evidence: string;
  created_at: number;
  updated_at: number;
  version: Generated<number>;
  deleted_at: number | null;
}

export interface SuggestionRejectionsTable {
  id: string;
  user_id: string;
  task_id: string | null;
  start_at: number;
  end_at: number;
  block_id: string;
  created_at: number;
}

export interface ReminderInstancesTable {
  id: string;
  user_id: string;
  item_kind: 'task' | 'event';
  item_id: string;
  occurrence_key: string | null;
  rule_id: string;
  fire_at: number;
  original_fire_at: number;
  status: 'pending' | 'sent' | 'cancelled';
  snoozed: number;
  night_delayed: number;
  sent_at: number | null;
  created_at: number;
}

export interface NotificationChannelsTable {
  id: string;
  user_id: string;
  kind: 'webpush' | 'ntfy' | 'gotify';
  name: string;
  config: string;
  enabled: number;
  last_test_at: number | null;
  last_error: string | null;
  created_at: number;
  updated_at: number;
  version: Generated<number>;
  deleted_at: number | null;
}

export interface NotificationsTable {
  id: string;
  user_id: string;
  kind: 'reminder' | 'system';
  title: string;
  body: string;
  item_kind: 'task' | 'event' | null;
  item_id: string | null;
  occurrence_key: string | null;
  created_at: number;
  read_at: number | null;
}

export interface WeeklyReportsTable {
  id: string;
  user_id: string;
  week_start_date: string;
  from_at: number;
  to_at: number;
  partial: number;
  generated_at: number;
  stale: number;
  data: string;
  created_at: number;
  updated_at: number;
  version: Generated<number>;
  deleted_at: number | null;
}

export interface AppliedMutationsTable {
  user_id: string;
  mutation_id: string;
  applied_at: number;
  status: number;
  response: string;
}

export interface JobsLeaseTable {
  name: string;
  holder: string;
  expires_at: number;
}

export interface UsedActionNoncesTable {
  nonce: string;
  expires_at: number;
}

export interface Database {
  instance_kv: InstanceKvTable;
  users: UsersTable;
  auth_throttle: AuthThrottleTable;
  sessions: SessionsTable;
  invites: InvitesTable;
  password_resets: PasswordResetsTable;
  api_tokens: ApiTokensTable;
  user_settings: UserSettingsTable;
  spaces: SpacesTable;
  projects: ProjectsTable;
  tasks: TasksTable;
  task_activity: TaskActivityTable;
  time_entries: TimeEntriesTable;
  events: EventsTable;
  event_overrides: EventOverridesTable;
  routines: RoutinesTable;
  blocks: BlocksTable;
  suggestion_rejections: SuggestionRejectionsTable;
  reminder_instances: ReminderInstancesTable;
  notification_channels: NotificationChannelsTable;
  notifications: NotificationsTable;
  weekly_reports: WeeklyReportsTable;
  applied_mutations: AppliedMutationsTable;
  jobs_lease: JobsLeaseTable;
  used_action_nonces: UsedActionNoncesTable;
}

export type Db = Database;
