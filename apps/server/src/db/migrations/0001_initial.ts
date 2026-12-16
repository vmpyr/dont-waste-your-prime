import { sql, type Kysely } from 'kysely';
import type { Database } from '../schema.ts';

export const m0001 = {
  up: async (db: Kysely<Database>): Promise<void> => {
    await db.schema.createTable('instance_kv').addColumn('key', 'text', (c) => c.primaryKey()).addColumn('value', 'text', (c) => c.notNull()).execute();

    await db.schema
      .createTable('users')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('email', 'text', (c) => c.notNull().unique())
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('password_hash', 'text', (c) => c.notNull())
      .addColumn('role', 'text', (c) => c.notNull())
      .addColumn('status', 'text', (c) => c.notNull())
      .addColumn('deletion_requested_at', 'bigint')
      .addColumn('avatar_color', 'text', (c) => c.notNull().defaultTo('indigo'))
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('last_active_at', 'bigint')
      .execute();

    await db.schema
      .createTable('auth_throttle')
      .addColumn('key', 'text', (c) => c.primaryKey())
      .addColumn('failures', 'integer', (c) => c.notNull())
      .addColumn('next_allowed_at', 'bigint', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .execute();

    await db.schema
      .createTable('sessions')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('expires_at', 'bigint', (c) => c.notNull())
      .addColumn('last_seen_at', 'bigint', (c) => c.notNull())
      .addColumn('user_agent', 'text')
      .execute();
    await db.schema.createIndex('sessions_user_id_idx').on('sessions').column('user_id').execute();

    await db.schema
      .createTable('invites')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('token_hash', 'text', (c) => c.notNull().unique())
      .addColumn('created_by', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('expires_at', 'bigint')
      .addColumn('used_at', 'bigint')
      .addColumn('used_by', 'text')
      .addColumn('revoked_at', 'bigint')
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .execute();

    await db.schema
      .createTable('password_resets')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('token_hash', 'text', (c) => c.notNull().unique())
      .addColumn('created_by', 'text')
      .addColumn('expires_at', 'bigint', (c) => c.notNull())
      .addColumn('used_at', 'bigint')
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .execute();
    await db.schema.createIndex('password_resets_user_id_idx').on('password_resets').column('user_id').execute();

    await db.schema
      .createTable('api_tokens')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('scope', 'text', (c) => c.notNull())
      .addColumn('token_hash', 'text', (c) => c.notNull().unique())
      .addColumn('prefix', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('last_used_at', 'bigint')
      .addColumn('revoked_at', 'bigint')
      .execute();
    await db.schema.createIndex('api_tokens_user_id_idx').on('api_tokens').column('user_id').execute();

    await db.schema
      .createTable('user_settings')
      .addColumn('user_id', 'text', (c) => c.primaryKey().references('users.id').onDelete('cascade'))
      .addColumn('data', 'text', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .addColumn('version', 'integer', (c) => c.notNull())
      .execute();

    await db.schema
      .createTable('spaces')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('kind', 'text', (c) => c.notNull())
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('color', 'text', (c) => c.notNull())
      .addColumn('icon', 'text', (c) => c.notNull())
      .addColumn('visible', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('archived_at', 'bigint')
      .addColumn('sort_order', 'integer', (c) => c.notNull())
      .addColumn('weekly_target_min', 'integer')
      .addColumn('default_reminders', 'text', (c) => c.notNull().defaultTo('[]'))
      .addColumn('ics_token', 'text', (c) => c.unique())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('deleted_at', 'bigint')
      .execute();
    await db.schema.createIndex('spaces_user_id_idx').on('spaces').column('user_id').execute();

    await db.schema
      .createTable('projects')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('space_id', 'text', (c) => c.notNull().references('spaces.id').onDelete('cascade'))
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('color', 'text', (c) => c.notNull())
      .addColumn('visible', 'integer', (c) => c.notNull())
      .addColumn('archived_at', 'bigint')
      .addColumn('sort_order', 'integer', (c) => c.notNull())
      .addColumn('weekly_target_min', 'integer')
      .addColumn('default_reminders', 'text', (c) => c.notNull().defaultTo('[]'))
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('deleted_at', 'bigint')
      .execute();
    await db.schema.createIndex('projects_user_id_idx').on('projects').column('user_id').execute();
    await db.schema.createIndex('projects_space_id_idx').on('projects').column('space_id').execute();

    await db.schema
      .createTable('routines')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('space_id', 'text', (c) => c.notNull().references('spaces.id').onDelete('cascade'))
      .addColumn('project_id', 'text', (c) => c.references('projects.id').onDelete('cascade'))
      .addColumn('title', 'text', (c) => c.notNull())
      .addColumn('mode', 'text', (c) => c.notNull())
      .addColumn('schedule', 'text', (c) => c.notNull())
      .addColumn('estimate_min', 'integer', (c) => c.notNull())
      .addColumn('priority', 'integer', (c) => c.notNull())
      .addColumn('reminders_mode', 'text', (c) => c.notNull())
      .addColumn('reminders', 'text', (c) => c.notNull().defaultTo('[]'))
      .addColumn('note_template', 'text', (c) => c.notNull().defaultTo('[]'))
      .addColumn('default_notes_md', 'text', (c) => c.notNull().defaultTo(''))
      .addColumn('archived_at', 'bigint')
      .addColumn('materialized_through', 'text')
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('deleted_at', 'bigint')
      .execute();
    await db.schema.createIndex('routines_user_id_idx').on('routines').column('user_id').execute();

    await db.schema
      .createTable('tasks')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('space_id', 'text', (c) => c.notNull().references('spaces.id').onDelete('cascade'))
      .addColumn('project_id', 'text', (c) => c.references('projects.id').onDelete('cascade'))
      .addColumn('title', 'text', (c) => c.notNull())
      .addColumn('notes_md', 'text', (c) => c.notNull().defaultTo(''))
      .addColumn('template_values', 'text', (c) => c.notNull().defaultTo('{}'))
      .addColumn('estimate_min', 'integer', (c) => c.notNull())
      .addColumn('start_at', 'bigint')
      .addColumn('end_at', 'bigint')
      .addColumn('deadline_at', 'bigint')
      .addColumn('deadline_all_day', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('priority', 'integer', (c) => c.notNull().defaultTo(3))
      .addColumn('status', 'text', (c) => c.notNull())
      .addColumn('status_before_close', 'text')
      .addColumn('reminders_mode', 'text', (c) => c.notNull().defaultTo('inherit'))
      .addColumn('reminders', 'text', (c) => c.notNull().defaultTo('[]'))
      .addColumn('routine_id', 'text', (c) => c.references('routines.id').onDelete('cascade'))
      .addColumn('occurrence_date', 'text')
      .addColumn('occurrence_slot', 'integer')
      .addColumn('slot_start', 'text')
      .addColumn('slot_end', 'text')
      .addColumn('period_key', 'text')
      .addColumn('detached', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('actual_start_at', 'bigint')
      .addColumn('finished_at', 'bigint')
      .addColumn('actual_duration_min', 'integer')
      .addColumn('reflection_reason', 'text')
      .addColumn('reflection_text', 'text')
      .addColumn('auto_skipped', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('logged', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('completed_at', 'bigint')
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('deleted_at', 'bigint')
      .execute();
    await db.schema.createIndex('tasks_user_id_start_idx').on('tasks').columns(['user_id', 'start_at']).execute();
    await db.schema.createIndex('tasks_user_id_status_idx').on('tasks').columns(['user_id', 'status']).execute();
    await db.schema.createIndex('tasks_user_id_deadline_idx').on('tasks').columns(['user_id', 'deadline_at']).execute();
    await db.schema.createIndex('tasks_routine_occ_idx').on('tasks').columns(['routine_id', 'occurrence_date']).execute();
    await db.schema
      .createIndex('tasks_unique_fixed_occ')
      .on('tasks')
      .columns(['routine_id', 'occurrence_date', 'occurrence_slot'])
      .where('routine_id', 'is not', null)
      .where(sql.ref('period_key'), 'is', null)
      .unique()
      .execute();
    await db.schema
      .createIndex('tasks_unique_flex_occ')
      .on('tasks')
      .columns(['routine_id', 'period_key', 'occurrence_slot'])
      .where('period_key', 'is not', null)
      .unique()
      .execute();

    await db.schema
      .createTable('task_activity')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('task_id', 'text', (c) => c.notNull().references('tasks.id').onDelete('cascade'))
      .addColumn('at', 'bigint', (c) => c.notNull())
      .addColumn('kind', 'text', (c) => c.notNull())
      .addColumn('data', 'text')
      .execute();
    await db.schema.createIndex('task_activity_user_id_idx').on('task_activity').column('user_id').execute();
    await db.schema.createIndex('task_activity_task_id_idx').on('task_activity').column('task_id').execute();

    await db.schema
      .createTable('time_entries')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('task_id', 'text', (c) => c.notNull().references('tasks.id').onDelete('cascade'))
      .addColumn('start_at', 'bigint', (c) => c.notNull())
      .addColumn('end_at', 'bigint')
      .addColumn('source', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('deleted_at', 'bigint')
      .execute();
    await db.schema.createIndex('time_entries_user_id_idx').on('time_entries').column('user_id').execute();
    await db.schema.createIndex('time_entries_task_id_idx').on('time_entries').column('task_id').execute();
    await db.schema
      .createIndex('time_entries_one_running')
      .on('time_entries')
      .column('user_id')
      .where(sql.ref('end_at'), 'is', null)
      .where(sql.ref('deleted_at'), 'is', null)
      .unique()
      .execute();

    await db.schema
      .createTable('events')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('space_id', 'text', (c) => c.notNull().references('spaces.id').onDelete('cascade'))
      .addColumn('project_id', 'text', (c) => c.references('projects.id').onDelete('cascade'))
      .addColumn('title', 'text', (c) => c.notNull())
      .addColumn('notes_md', 'text', (c) => c.notNull())
      .addColumn('all_day', 'integer', (c) => c.notNull())
      .addColumn('floating', 'integer', (c) => c.notNull())
      .addColumn('busy', 'integer', (c) => c.notNull())
      .addColumn('tz', 'text', (c) => c.notNull())
      .addColumn('start_at', 'bigint')
      .addColumn('end_at', 'bigint')
      .addColumn('start_local', 'text')
      .addColumn('end_local', 'text')
      .addColumn('start_date', 'text')
      .addColumn('end_date', 'text')
      .addColumn('recurrence', 'text')
      .addColumn('since_year', 'integer')
      .addColumn('since_label', 'text')
      .addColumn('reminders_mode', 'text', (c) => c.notNull())
      .addColumn('reminders', 'text', (c) => c.notNull().defaultTo('[]'))
      .addColumn('ics_uid', 'text')
      .addColumn('series_parent_id', 'text')
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('deleted_at', 'bigint')
      .execute();
    await db.schema.createIndex('events_user_id_idx').on('events').column('user_id').execute();

    await db.schema
      .createTable('event_overrides')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('event_id', 'text', (c) => c.notNull().references('events.id').onDelete('cascade'))
      .addColumn('occurrence_key', 'text', (c) => c.notNull())
      .addColumn('cancelled', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('patch', 'text', (c) => c.notNull().defaultTo('{}'))
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('deleted_at', 'bigint')
      .execute();
    await db.schema.createIndex('event_overrides_user_id_idx').on('event_overrides').column('user_id').execute();
    await db.schema
      .createIndex('event_overrides_event_key_unique')
      .on('event_overrides')
      .columns(['event_id', 'occurrence_key'])
      .unique()
      .execute();

    await db.schema
      .createTable('blocks')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('kind', 'text', (c) => c.notNull())
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('weekdays', 'text', (c) => c.notNull())
      .addColumn('start', 'text', (c) => c.notNull())
      .addColumn('end', 'text', (c) => c.notNull())
      .addColumn('confidence', 'real')
      .addColumn('source', 'text', (c) => c.notNull())
      .addColumn('suppressed', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('evidence', 'text', (c) => c.notNull().defaultTo('{}'))
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('deleted_at', 'bigint')
      .execute();
    await db.schema.createIndex('blocks_user_id_idx').on('blocks').column('user_id').execute();

    await db.schema
      .createTable('suggestion_rejections')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('task_id', 'text', (c) => c.references('tasks.id').onDelete('cascade'))
      .addColumn('start_at', 'bigint', (c) => c.notNull())
      .addColumn('end_at', 'bigint', (c) => c.notNull())
      .addColumn('block_id', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .execute();
    await db.schema.createIndex('suggestion_rejections_user_id_idx').on('suggestion_rejections').column('user_id').execute();

    await db.schema
      .createTable('reminder_instances')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('item_kind', 'text', (c) => c.notNull())
      .addColumn('item_id', 'text', (c) => c.notNull())
      .addColumn('occurrence_key', 'text')
      .addColumn('rule_id', 'text', (c) => c.notNull())
      .addColumn('fire_at', 'bigint', (c) => c.notNull())
      .addColumn('original_fire_at', 'bigint', (c) => c.notNull())
      .addColumn('status', 'text', (c) => c.notNull())
      .addColumn('snoozed', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('night_delayed', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('sent_at', 'bigint')
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .execute();
    await db.schema.createIndex('reminder_instances_user_id_idx').on('reminder_instances').column('user_id').execute();
    await db.schema
      .createIndex('reminder_instances_status_fire_idx')
      .on('reminder_instances')
      .columns(['status', 'fire_at'])
      .execute();
    await db.schema.createIndex('reminder_instances_item_idx').on('reminder_instances').columns(['item_kind', 'item_id']).execute();

    await db.schema
      .createTable('notification_channels')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('kind', 'text', (c) => c.notNull())
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('config', 'text', (c) => c.notNull())
      .addColumn('enabled', 'integer', (c) => c.notNull())
      .addColumn('last_test_at', 'bigint')
      .addColumn('last_error', 'text')
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('deleted_at', 'bigint')
      .execute();
    await db.schema.createIndex('notification_channels_user_id_idx').on('notification_channels').column('user_id').execute();

    await db.schema
      .createTable('notifications')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('kind', 'text', (c) => c.notNull())
      .addColumn('title', 'text', (c) => c.notNull())
      .addColumn('body', 'text', (c) => c.notNull())
      .addColumn('item_kind', 'text')
      .addColumn('item_id', 'text')
      .addColumn('occurrence_key', 'text')
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('read_at', 'bigint')
      .execute();
    await db.schema.createIndex('notifications_user_id_idx').on('notifications').column('user_id').execute();

    await db.schema
      .createTable('weekly_reports')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('week_start_date', 'text', (c) => c.notNull())
      .addColumn('from_at', 'bigint', (c) => c.notNull())
      .addColumn('to_at', 'bigint', (c) => c.notNull())
      .addColumn('partial', 'integer', (c) => c.notNull())
      .addColumn('generated_at', 'bigint', (c) => c.notNull())
      .addColumn('stale', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('data', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('deleted_at', 'bigint')
      .execute();
    await db.schema.createIndex('weekly_reports_user_id_idx').on('weekly_reports').column('user_id').execute();
    await db.schema
      .createIndex('weekly_reports_user_week_unique')
      .on('weekly_reports')
      .columns(['user_id', 'week_start_date'])
      .unique()
      .execute();

    await db.schema
      .createTable('applied_mutations')
      .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
      .addColumn('mutation_id', 'text', (c) => c.notNull())
      .addColumn('applied_at', 'bigint', (c) => c.notNull())
      .addColumn('status', 'integer', (c) => c.notNull())
      .addColumn('response', 'text', (c) => c.notNull())
      .addPrimaryKeyConstraint('applied_mutations_pk', ['user_id', 'mutation_id'])
      .execute();

    await db.schema
      .createTable('jobs_lease')
      .addColumn('name', 'text', (c) => c.primaryKey())
      .addColumn('holder', 'text', (c) => c.notNull())
      .addColumn('expires_at', 'bigint', (c) => c.notNull())
      .execute();
  },
  down: async (db: Kysely<Database>): Promise<void> => {
    for (const table of [
      'jobs_lease',
      'applied_mutations',
      'weekly_reports',
      'notifications',
      'notification_channels',
      'reminder_instances',
      'suggestion_rejections',
      'blocks',
      'routines',
      'event_overrides',
      'events',
      'time_entries',
      'task_activity',
      'tasks',
      'projects',
      'spaces',
      'user_settings',
      'api_tokens',
      'password_resets',
      'invites',
      'sessions',
      'auth_throttle',
      'users',
      'instance_kv',
    ]) {
      await db.schema.dropTable(table).ifExists().execute();
    }
  },
};