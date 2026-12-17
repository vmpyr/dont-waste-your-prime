import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import { RoleSchema, UserStatusSchema, type Role, type UserStatus } from '@prime/contracts';
import type { Database, UsersTable } from '../db/schema.ts';
import { newRowId, nowMs } from './mappers.ts';

export interface UserDomain {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: Role;
  status: UserStatus;
  deletionRequestedAt: number | null;
  avatarColor: string;
  createdAt: number;
  lastActiveAt: number | null;
}

export interface UserInsert {
  email: string;
  name: string;
  passwordHash: string;
  role?: Role;
  status?: UserStatus;
  avatarColor?: string;
  deletionRequestedAt?: number | null;
}

export interface UserPatch {
  name?: string;
  passwordHash?: string;
  role?: Role;
  status?: UserStatus;
  deletionRequestedAt?: number | null;
  lastActiveAt?: number | null;
  avatarColor?: string;
}

function userRow(r: UsersTable): UserDomain {
  return {
    id: r.id,
    email: r.email,
    name: r.name,
    passwordHash: r.password_hash,
    role: RoleSchema.parse(r.role),
    status: UserStatusSchema.parse(r.status),
    deletionRequestedAt: r.deletion_requested_at,
    avatarColor: r.avatar_color,
    createdAt: r.created_at,
    lastActiveAt: r.last_active_at,
  };
}

export interface SessionInsert {
  id: string;
  userId: string;
  expiresAt: number;
  userAgent?: string | null;
}

export interface SessionDomain {
  id: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
  lastSeenAt: number;
  userAgent: string | null;
}

export interface InviteInsert {
  id: string;
  tokenHash: string;
  createdBy: string;
  expiresAt?: number | null;
}

export interface InviteDomain {
  id: string;
  tokenHash: string;
  createdBy: string;
  expiresAt: number | null;
  usedAt: number | null;
  usedBy: string | null;
  revokedAt: number | null;
  createdAt: number;
}

export interface PasswordResetInsert {
  id: string;
  userId: string;
  tokenHash: string;
  createdBy?: string | null;
  expiresAt: number;
}

export interface PasswordResetDomain {
  id: string;
  userId: string;
  tokenHash: string;
  createdBy: string | null;
  expiresAt: number;
  usedAt: number | null;
  createdAt: number;
}

export interface ApiTokenInsert {
  id: string;
  userId: string;
  name: string;
  scope: 'read' | 'rw';
  tokenHash: string;
  prefix: string;
}

export interface ApiTokenDomain {
  id: string;
  userId: string;
  name: string;
  scope: 'read' | 'rw';
  tokenHash: string;
  prefix: string;
  createdAt: number;
  lastUsedAt: number | null;
  revokedAt: number | null;
}

export interface ThrottleEntry {
  failures: number;
  nextAllowedAt: number;
  updatedAt: number;
}

export interface DueReminder {
  id: string;
  userId: string;
  itemKind: 'task' | 'event';
  itemId: string;
  occurrenceKey: string | null;
  ruleId: string;
  fireAt: number;
  originalFireAt: number;
  snoozed: boolean;
}

export interface DueOccurrence {
  taskId: string;
  userId: string;
  endAt: number;
}

export interface SystemRepos {
  instanceKv: {
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
    delete(key: string): Promise<void>;
    /** Insert only when absent (race-safe first-writer-wins). */
    setIfAbsent(key: string, value: string): Promise<void>;
    /** Insert only if absent; returns false when the key already exists. */
    insertIfAbsent(key: string, value: string): Promise<boolean>;
    /** Delete every key starting with `prefix` (cleanup of legacy rows). */
    deleteByPrefix(prefix: string): Promise<void>;
  };
  users: {
    findById(id: string): Promise<UserDomain | null>;
    findByEmail(email: string): Promise<UserDomain | null>;
    list(): Promise<UserDomain[]>;
    insert(data: UserInsert): Promise<UserDomain>;
    update(id: string, patch: UserPatch): Promise<UserDomain | null>;
    hardDelete(id: string): Promise<void>;
    /** Active-admin count (used for last-admin protection inside transactions). */
    countActiveAdmins(): Promise<number>;
  };
  sessions: {
    findById(id: string): Promise<SessionDomain | null>;
    insert(session: SessionInsert): Promise<SessionDomain>;
    updateLastSeen(id: string, at: number): Promise<void>;
    extendExpiry(id: string, expiresAt: number): Promise<void>;
    deleteById(id: string): Promise<void>;
    deleteByUser(userId: string): Promise<void>;
    deleteExpired(now: number): Promise<void>;
  };
  /** Unscoped idempotency records (any user) — mirrors services/admin/systemStore.ts. */
  appliedMutations: {
    get(userId: string, mutationId: string): Promise<{ status: number; response: string } | null>;
    put(
      userId: string,
      mutationId: string,
      status: number,
      response: string,
      appliedAt: number,
    ): Promise<void>;
    /** Delete rows older than `before` (cleanup job). */
    purge(before: number): Promise<void>;
  };
  invites: {
    findByTokenHash(hash: string): Promise<InviteDomain | null>;
    list(): Promise<InviteDomain[]>;
    insert(invite: InviteInsert): Promise<InviteDomain>;
    update(
      id: string,
      patch: Partial<Pick<InviteDomain, 'usedAt' | 'usedBy' | 'revokedAt' | 'expiresAt'>>,
    ): Promise<InviteDomain | null>;
    /** Single-use claim: mark used only when still unused/unrevoked/unexpired. */
    claim(id: string, now: number, usedBy: string): Promise<boolean>;
    delete(id: string): Promise<void>;
    /** Delete unused invites expired before `now` (cleanup job). */
    purgeExpired(now: number): Promise<void>;
  };
  passwordResets: {
    findByTokenHash(hash: string): Promise<PasswordResetDomain | null>;
    insert(reset: PasswordResetInsert): Promise<PasswordResetDomain>;
    markUsed(id: string, at: number): Promise<void>;
    /** Single-use claim: mark used only when still unused and unexpired. */
    claim(id: string, now: number): Promise<boolean>;
    /** Invalidate every still-unused reset for a user (new link / password change). */
    invalidateForUser(userId: string, at: number): Promise<void>;
    /** Delete expired resets (cleanup job). */
    purgeExpired(now: number): Promise<void>;
  };
  apiTokens: {
    findByTokenHash(hash: string): Promise<ApiTokenDomain | null>;
    listByUser(userId: string): Promise<ApiTokenDomain[]>;
    insert(token: ApiTokenInsert): Promise<ApiTokenDomain>;
    touchLastUsed(id: string, at: number): Promise<void>;
    revoke(id: string): Promise<void>;
    revokeByUser(userId: string): Promise<void>;
    delete(id: string): Promise<void>;
  };
  authThrottle: {
    get(key: string): Promise<ThrottleEntry | null>;
    upsert(key: string, failures: number, nextAllowedAt: number): Promise<void>;
    /** Atomic check-and-increment: reserves one failure slot, returns the new state. */
    reserve(
      key: string,
      now: number,
    ): Promise<{
      locked: boolean;
      failures: number;
      nextAllowedAt: number;
      retryAfterSec?: number;
    }>;
    /** Extend (never shorten) the lockout window for a key. */
    setNextAllowed(key: string, at: number): Promise<void>;
    delete(key: string): Promise<void>;
    deleteIdle(before: number): Promise<void>;
  };
  jobsLease: {
    acquire(name: string, holder: string, ttlMs: number): Promise<boolean>;
    release(name: string, holder: string): Promise<void>;
  };
  /** Single-use notify action nonces (claimed atomically by primary key). */
  usedActionNonces: {
    /** Returns false when the nonce was already claimed. */
    claim(nonce: string, expiresAt: number): Promise<boolean>;
    purgeExpired(now: number): Promise<void>;
  };
  /** Drop every web-push channel (VAPID key regeneration invalidates all). */
  deleteAllWebpushChannels(): Promise<void>;
  /** Job-wide scans (not user-scoped). */
  dueReminders(now: number, limit?: number): Promise<DueReminder[]>;
  occurrencesToAutoSkip(now: number, limit?: number): Promise<DueOccurrence[]>;
  /** Routine occurrences + recurring events across all users (reminders.extend). */
  listRecurringReminderTargets(
    limit?: number,
  ): Promise<{ userId: string; kind: 'task' | 'event'; itemId: string }[]>;
  notifications: {
    /** Delete rows created before `before` across all users (cleanup job). */
    purgeOld(before: number): Promise<void>;
  };
  /** Cleanup — hard-purge soft-deleted user rows across all tables. */
  purgeSoftDeleted(before: number): Promise<void>;
}

export function systemRepos(db: Kysely<Database>): SystemRepos {
  return {
    instanceKv: {
      get: async (key) => {
        const r = await db
          .selectFrom('instance_kv')
          .select('value')
          .where('key', '=', key)
          .executeTakeFirst();
        return r?.value ?? null;
      },
      set: async (key, value) => {
        await db
          .insertInto('instance_kv')
          .values({ key, value })
          .onConflict((oc) => oc.column('key').doUpdateSet({ value }))
          .execute();
      },
      setIfAbsent: async (key, value) => {
        await db
          .insertInto('instance_kv')
          .values({ key, value })
          .onConflict((oc) => oc.column('key').doNothing())
          .execute();
      },
      insertIfAbsent: async (key, value) => {
        const r = await db
          .insertInto('instance_kv')
          .values({ key, value })
          .onConflict((oc) => oc.column('key').doNothing())
          .returning('key')
          .executeTakeFirst();
        return r != null;
      },
      deleteByPrefix: async (prefix) => {
        await db.deleteFrom('instance_kv').where('key', 'like', `${prefix}%`).execute();
      },
      delete: async (key) => {
        await db.deleteFrom('instance_kv').where('key', '=', key).execute();
      },
    },
    users: {
      findById: async (id) => {
        const r = await db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst();
        return r ? userRow(r) : null;
      },
      findByEmail: async (email) => {
        const r = await db
          .selectFrom('users')
          .selectAll()
          .where('email', '=', email.toLowerCase())
          .executeTakeFirst();
        return r ? userRow(r) : null;
      },
      list: async () => {
        const rows = await db
          .selectFrom('users')
          .selectAll()
          .orderBy('created_at', 'asc')
          .execute();
        return rows.map(userRow);
      },
      insert: async (data) => {
        const r = await db
          .insertInto('users')
          .values({
            id: newRowId(),
            email: data.email.toLowerCase(),
            name: data.name,
            password_hash: data.passwordHash,
            role: data.role ?? 'user',
            status: data.status ?? 'active',
            deletion_requested_at: data.deletionRequestedAt ?? null,
            avatar_color: data.avatarColor ?? 'indigo',
            created_at: nowMs(),
            last_active_at: null,
          })
          .returningAll()
          .executeTakeFirst();
        if (!r) throw new Error('insert user failed');
        return userRow(r);
      },
      update: async (id, patch) => {
        const set: Record<string, unknown> = {};
        if (patch.name !== undefined) set.name = patch.name;
        if (patch.passwordHash !== undefined) set.password_hash = patch.passwordHash;
        if (patch.role !== undefined) set.role = patch.role;
        if (patch.status !== undefined) set.status = patch.status;
        if (patch.deletionRequestedAt !== undefined)
          set.deletion_requested_at = patch.deletionRequestedAt;
        if (patch.lastActiveAt !== undefined) set.last_active_at = patch.lastActiveAt;
        if (patch.avatarColor !== undefined) set.avatar_color = patch.avatarColor;
        const r = await db
          .updateTable('users')
          .set(set)
          .where('id', '=', id)
          .returningAll()
          .executeTakeFirst();
        return r ? userRow(r) : null;
      },
      hardDelete: async (id) => {
        await db.deleteFrom('users').where('id', '=', id).execute();
      },
      countActiveAdmins: async () => {
        const rows = await db.selectFrom('users').select(['role', 'status']).execute();
        return rows.filter((r) => r.role === 'admin' && r.status === 'active').length;
      },
    },
    sessions: {
      findById: async (id) => {
        const r = await db
          .selectFrom('sessions')
          .selectAll()
          .where('id', '=', id)
          .executeTakeFirst();
        if (!r) return null;
        return {
          id: r.id,
          userId: r.user_id,
          createdAt: r.created_at,
          expiresAt: r.expires_at,
          lastSeenAt: r.last_seen_at,
          userAgent: r.user_agent,
        };
      },
      insert: async (session) => {
        const at = nowMs();
        const r = await db
          .insertInto('sessions')
          .values({
            id: session.id,
            user_id: session.userId,
            created_at: at,
            expires_at: session.expiresAt,
            last_seen_at: at,
            user_agent: session.userAgent ?? null,
          })
          .returningAll()
          .executeTakeFirst();
        if (!r) throw new Error('insert session failed');
        return {
          id: r.id,
          userId: r.user_id,
          createdAt: r.created_at,
          expiresAt: r.expires_at,
          lastSeenAt: r.last_seen_at,
          userAgent: r.user_agent,
        };
      },
      updateLastSeen: async (id, at) => {
        await db.updateTable('sessions').set({ last_seen_at: at }).where('id', '=', id).execute();
      },
      extendExpiry: async (id, expiresAt) => {
        await db
          .updateTable('sessions')
          .set({ expires_at: expiresAt })
          .where('id', '=', id)
          .execute();
      },
      deleteById: async (id) => {
        await db.deleteFrom('sessions').where('id', '=', id).execute();
      },
      deleteByUser: async (userId) => {
        await db.deleteFrom('sessions').where('user_id', '=', userId).execute();
      },
      deleteExpired: async (now) => {
        await db.deleteFrom('sessions').where('expires_at', '<', now).execute();
      },
    },
    invites: {
      findByTokenHash: async (hash) => {
        const r = await db
          .selectFrom('invites')
          .selectAll()
          .where('token_hash', '=', hash)
          .executeTakeFirst();
        return r ? inviteRow(r) : null;
      },
      list: async () => {
        const rows = await db
          .selectFrom('invites')
          .selectAll()
          .orderBy('created_at', 'desc')
          .execute();
        return rows.map(inviteRow);
      },
      insert: async (invite) => {
        const r = await db
          .insertInto('invites')
          .values({
            id: invite.id,
            token_hash: invite.tokenHash,
            created_by: invite.createdBy,
            expires_at: invite.expiresAt ?? null,
            used_at: null,
            used_by: null,
            revoked_at: null,
            created_at: nowMs(),
          })
          .returningAll()
          .executeTakeFirst();
        if (!r) throw new Error('insert invite failed');
        return inviteRow(r);
      },
      update: async (id, patch) => {
        const set: Record<string, unknown> = {};
        if (patch.usedAt !== undefined) set.used_at = patch.usedAt;
        if (patch.usedBy !== undefined) set.used_by = patch.usedBy;
        if (patch.revokedAt !== undefined) set.revoked_at = patch.revokedAt;
        if (patch.expiresAt !== undefined) set.expires_at = patch.expiresAt;
        const r = await db
          .updateTable('invites')
          .set(set)
          .where('id', '=', id)
          .returningAll()
          .executeTakeFirst();
        return r ? inviteRow(r) : null;
      },
      claim: async (id, now, usedBy) => {
        const r = await db
          .updateTable('invites')
          .set({ used_at: now, used_by: usedBy })
          .where('id', '=', id)
          .where('used_at', 'is', null)
          .where('revoked_at', 'is', null)
          .where((eb) => eb.or([eb('expires_at', 'is', null), eb('expires_at', '>', now)]))
          .returning('id')
          .executeTakeFirst();
        return r != null;
      },
      delete: async (id) => {
        await db.deleteFrom('invites').where('id', '=', id).execute();
      },
      purgeExpired: async (now) => {
        await db
          .deleteFrom('invites')
          .where('expires_at', 'is not', null)
          .where('expires_at', '<', now)
          .where('used_at', 'is', null)
          .where('revoked_at', 'is', null)
          .execute();
      },
    },
    passwordResets: {
      findByTokenHash: async (hash) => {
        const r = await db
          .selectFrom('password_resets')
          .selectAll()
          .where('token_hash', '=', hash)
          .executeTakeFirst();
        return r ? resetRow(r) : null;
      },
      insert: async (reset) => {
        const r = await db
          .insertInto('password_resets')
          .values({
            id: reset.id,
            user_id: reset.userId,
            token_hash: reset.tokenHash,
            created_by: reset.createdBy ?? null,
            expires_at: reset.expiresAt,
            used_at: null,
            created_at: nowMs(),
          })
          .returningAll()
          .executeTakeFirst();
        if (!r) throw new Error('insert password reset failed');
        return resetRow(r);
      },
      markUsed: async (id, at) => {
        await db.updateTable('password_resets').set({ used_at: at }).where('id', '=', id).execute();
      },
      claim: async (id, now) => {
        const r = await db
          .updateTable('password_resets')
          .set({ used_at: now })
          .where('id', '=', id)
          .where('used_at', 'is', null)
          .where('expires_at', '>', now)
          .returning('id')
          .executeTakeFirst();
        return r != null;
      },
      invalidateForUser: async (userId, at) => {
        await db
          .updateTable('password_resets')
          .set({ used_at: at })
          .where('user_id', '=', userId)
          .where('used_at', 'is', null)
          .execute();
      },
      purgeExpired: async (now) => {
        await db
          .deleteFrom('password_resets')
          .where('expires_at', '<', now)
          .where('used_at', 'is', null)
          .execute();
      },
    },
    apiTokens: {
      findByTokenHash: async (hash) => {
        const r = await db
          .selectFrom('api_tokens')
          .selectAll()
          .where('token_hash', '=', hash)
          .executeTakeFirst();
        return r ? tokenRow(r) : null;
      },
      listByUser: async (userId) => {
        const rows = await db
          .selectFrom('api_tokens')
          .selectAll()
          .where('user_id', '=', userId)
          .orderBy('created_at', 'asc')
          .execute();
        return rows.map(tokenRow);
      },
      insert: async (token) => {
        const r = await db
          .insertInto('api_tokens')
          .values({
            id: token.id,
            user_id: token.userId,
            name: token.name,
            scope: token.scope,
            token_hash: token.tokenHash,
            prefix: token.prefix,
            created_at: nowMs(),
            last_used_at: null,
            revoked_at: null,
          })
          .returningAll()
          .executeTakeFirst();
        if (!r) throw new Error('insert api token failed');
        return tokenRow(r);
      },
      touchLastUsed: async (id, at) => {
        await db.updateTable('api_tokens').set({ last_used_at: at }).where('id', '=', id).execute();
      },
      revoke: async (id) => {
        await db
          .updateTable('api_tokens')
          .set({ revoked_at: nowMs() })
          .where('id', '=', id)
          .execute();
      },
      revokeByUser: async (userId) => {
        await db
          .updateTable('api_tokens')
          .set({ revoked_at: nowMs() })
          .where('user_id', '=', userId)
          .where('revoked_at', 'is', null)
          .execute();
      },
      delete: async (id) => {
        await db.deleteFrom('api_tokens').where('id', '=', id).execute();
      },
    },
    authThrottle: {
      get: async (key) => {
        const r = await db
          .selectFrom('auth_throttle')
          .selectAll()
          .where('key', '=', key)
          .executeTakeFirst();
        return r
          ? { failures: r.failures, nextAllowedAt: r.next_allowed_at, updatedAt: r.updated_at }
          : null;
      },
      upsert: async (key, failures, nextAllowedAt) => {
        await db
          .insertInto('auth_throttle')
          .values({ key, failures, next_allowed_at: nextAllowedAt, updated_at: nowMs() })
          .onConflict((oc) =>
            oc.column('key').doUpdateSet({
              failures,
              next_allowed_at: nextAllowedAt,
              updated_at: nowMs(),
            }),
          )
          .execute();
      },
      reserve: async (key, now) => {
        // Already locked → report the remaining lockout without counting this attempt.
        const existing = await db
          .selectFrom('auth_throttle')
          .select(['failures', 'next_allowed_at'])
          .where('key', '=', key)
          .executeTakeFirst();
        if (existing != null && existing.next_allowed_at > now) {
          return {
            locked: true,
            failures: existing.failures,
            nextAllowedAt: existing.next_allowed_at,
            retryAfterSec: Math.ceil((existing.next_allowed_at - now) / 1000),
          };
        }
        // Atomic reserve: INSERT 1 or increment, returning the new count.
        const r = await db
          .insertInto('auth_throttle')
          .values({ key, failures: 1, next_allowed_at: 0, updated_at: now })
          .onConflict((oc) =>
            oc.column('key').doUpdateSet({
              failures: sql`${sql.ref('auth_throttle.failures')} + 1`,
              updated_at: now,
            }),
          )
          .returning(['failures', 'next_allowed_at'])
          .executeTakeFirst();
        if (!r) throw new Error('throttle reserve failed');
        return { locked: false, failures: r.failures, nextAllowedAt: r.next_allowed_at };
      },
      setNextAllowed: async (key, at) => {
        await db
          .updateTable('auth_throttle')
          .set({
            // Only ever extend the lockout (portable across sqlite + pg).
            next_allowed_at: sql<number>`case when ${sql.ref('auth_throttle.next_allowed_at')} > ${at} then ${sql.ref('auth_throttle.next_allowed_at')} else ${at} end`,
          })
          .where('key', '=', key)
          .execute();
      },
      delete: async (key) => {
        await db.deleteFrom('auth_throttle').where('key', '=', key).execute();
      },
      deleteIdle: async (before) => {
        await db.deleteFrom('auth_throttle').where('updated_at', '<', before).execute();
      },
    },
    jobsLease: {
      acquire: async (name, holder, ttlMs) => {
        const now = nowMs();
        const existing = await db
          .selectFrom('jobs_lease')
          .selectAll()
          .where('name', '=', name)
          .executeTakeFirst();
        if (!existing) {
          try {
            await db
              .insertInto('jobs_lease')
              .values({ name, holder, expires_at: now + ttlMs })
              .execute();
            return true;
          } catch {
            return false;
          }
        }
        if (existing.holder === holder) {
          await db
            .updateTable('jobs_lease')
            .set({ expires_at: now + ttlMs })
            .where('name', '=', name)
            .execute();
          return true;
        }
        if (existing.expires_at <= now) {
          const updated = await db
            .updateTable('jobs_lease')
            .set({ holder, expires_at: now + ttlMs })
            .where('name', '=', name)
            .where('expires_at', '<=', now)
            .execute();
          return (updated[0]?.numUpdatedRows ?? 0n) > 0n;
        }
        return false;
      },
      release: async (name, holder) => {
        await db
          .deleteFrom('jobs_lease')
          .where('name', '=', name)
          .where('holder', '=', holder)
          .execute();
      },
    },
    usedActionNonces: {
      claim: async (nonce, expiresAt) => {
        const r = await db
          .insertInto('used_action_nonces')
          .values({ nonce, expires_at: expiresAt })
          .onConflict((oc) => oc.column('nonce').doNothing())
          .returning('nonce')
          .executeTakeFirst();
        return r != null;
      },
      purgeExpired: async (now) => {
        await db.deleteFrom('used_action_nonces').where('expires_at', '<', now).execute();
      },
    },
    deleteAllWebpushChannels: async () => {
      await db.deleteFrom('notification_channels').where('kind', '=', 'webpush').execute();
    },
    dueReminders: async (now, limit = 100) => {
      const rows = await db
        .selectFrom('reminder_instances')
        .selectAll()
        .where('status', '=', 'pending')
        .where('fire_at', '<=', now)
        .limit(limit)
        .execute();
      return rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        itemKind: r.item_kind,
        itemId: r.item_id,
        occurrenceKey: r.occurrence_key,
        ruleId: r.rule_id,
        fireAt: r.fire_at,
        originalFireAt: r.original_fire_at,
        snoozed: r.snoozed === 1,
      }));
    },
    occurrencesToAutoSkip: async (now, limit = 100) => {
      const rows = await db
        .selectFrom('tasks')
        .select(['id', 'user_id', 'end_at'])
        .where('status', '=', 'scheduled')
        .where('deleted_at', 'is', null)
        .where('end_at', 'is not', null)
        .limit(limit)
        .execute();
      // The auto-skip job refines the exact window from user settings
      // (end_at + grace + autoSkipAfter); here we only need candidates whose
      // end_at is already in the past.
      return rows
        .filter((r): r is typeof r & { end_at: number } => r.end_at != null && r.end_at < now)
        .map((r) => ({ taskId: r.id, userId: r.user_id, endAt: r.end_at }));
    },
    listRecurringReminderTargets: async (limit = 1000) => {
      const [tasks, events] = await Promise.all([
        db
          .selectFrom('tasks')
          .select(['user_id', 'id'])
          .where('routine_id', 'is not', null)
          .where('deleted_at', 'is', null)
          .limit(limit)
          .execute(),
        db
          .selectFrom('events')
          .select(['user_id', 'id'])
          .where('recurrence', 'is not', null)
          .where('deleted_at', 'is', null)
          .limit(limit)
          .execute(),
      ]);
      return [
        ...tasks.map((t) => ({ userId: t.user_id, kind: 'task' as const, itemId: t.id })),
        ...events.map((e) => ({ userId: e.user_id, kind: 'event' as const, itemId: e.id })),
      ];
    },
    appliedMutations: {
      get: async (userId, mutationId) => {
        const r = await db
          .selectFrom('applied_mutations')
          .select(['status', 'response'])
          .where('user_id', '=', userId)
          .where('mutation_id', '=', mutationId)
          .executeTakeFirst();
        return r ? { status: r.status, response: r.response } : null;
      },
      put: async (userId, mutationId, status, response, appliedAt) => {
        await db
          .insertInto('applied_mutations')
          .values({
            user_id: userId,
            mutation_id: mutationId,
            applied_at: appliedAt,
            status,
            response,
          })
          .execute();
      },
      purge: async (before) => {
        await db.deleteFrom('applied_mutations').where('applied_at', '<', before).execute();
      },
    },
    notifications: {
      purgeOld: async (before) => {
        await db.deleteFrom('notifications').where('created_at', '<', before).execute();
      },
    },
    purgeSoftDeleted: async (before) => {
      const tables = [
        'tasks',
        'events',
        'routines',
        'spaces',
        'projects',
        'time_entries',
        'blocks',
        'weekly_reports',
        'notification_channels',
      ] as const;
      for (const table of tables) {
        await db
          .deleteFrom(table)
          .where('deleted_at', 'is not', null)
          .where('deleted_at', '<', before)
          .execute();
      }
    },
  };
}

function inviteRow(r: {
  id: string;
  token_hash: string;
  created_by: string;
  expires_at: number | null;
  used_at: number | null;
  used_by: string | null;
  revoked_at: number | null;
  created_at: number;
}): InviteDomain {
  return {
    id: r.id,
    tokenHash: r.token_hash,
    createdBy: r.created_by,
    expiresAt: r.expires_at,
    usedAt: r.used_at,
    usedBy: r.used_by,
    revokedAt: r.revoked_at,
    createdAt: r.created_at,
  };
}

function resetRow(r: {
  id: string;
  user_id: string;
  token_hash: string;
  created_by: string | null;
  expires_at: number;
  used_at: number | null;
  created_at: number;
}): PasswordResetDomain {
  return {
    id: r.id,
    userId: r.user_id,
    tokenHash: r.token_hash,
    createdBy: r.created_by,
    expiresAt: r.expires_at,
    usedAt: r.used_at,
    createdAt: r.created_at,
  };
}

function tokenRow(r: {
  id: string;
  user_id: string;
  name: string;
  scope: 'read' | 'rw';
  token_hash: string;
  prefix: string;
  created_at: number;
  last_used_at: number | null;
  revoked_at: number | null;
}): ApiTokenDomain {
  return {
    id: r.id,
    userId: r.user_id,
    name: r.name,
    scope: r.scope,
    tokenHash: r.token_hash,
    prefix: r.prefix,
    createdAt: r.created_at,
    lastUsedAt: r.last_used_at,
    revokedAt: r.revoked_at,
  };
}
