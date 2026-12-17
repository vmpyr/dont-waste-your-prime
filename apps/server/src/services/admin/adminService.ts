import { ApiError, newId, type AdminInstanceDTO, type AdminUserDTO, type RegistrationMode } from '@prime/contracts';
import { sql } from 'kysely';
import { sha256Hex, randomToken } from '../../crypto/tokens.ts';
import { VERSION } from '../../config.ts';
import { systemRepos } from '../../repos/index.ts';
import type { UserDomain } from '../../repos/system.ts';
import type { Deps } from '../context.ts';

const RESET_TTL_MS = 24 * 60 * 60 * 1000;
const INVITE_TTL: Record<'24h' | '7d' | 'never', number | null> = {
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  never: null,
};
const INVITE_TOKEN_KV_PREFIX = 'invite_token:';

/** Arbitrary fixed key so concurrent pg transactions serialize admin changes. */
const ADMIN_LOCK_ID = 7_242_021;

function adminUserDto(u: UserDomain): AdminUserDTO {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    status: u.status,
    avatarColor: u.avatarColor,
    createdAt: u.createdAt,
    lastActiveAt: u.lastActiveAt,
    deletionRequestedAt: u.deletionRequestedAt,
  };
}

/**
 * Count-then-mutate admin operations are serialized so the last-active-admin
 * invariant holds under concurrency: advisory xact lock on Postgres, SQLite's
 * single-writer transactions cover it already.
 */

/** Last admin may not lose their admin role, status, or account. */
function assertNotLastAdmin(count: number): void {
  if (count <= 1) {
    throw new ApiError('conflict', 'Cannot remove the last active admin');
  }
}

export async function listUsers(deps: Deps): Promise<AdminUserDTO[]> {
  const users = await systemRepos(deps.db).users.list();
  return users.map(adminUserDto);
}

export async function patchUser(
  deps: Deps,
  id: string,
  patch: { status?: 'active' | 'disabled' | 'pending_deletion'; role?: 'admin' | 'user' },
): Promise<AdminUserDTO> {
  return deps.db.transaction().execute(async (trx) => {
    const sys = systemRepos(trx);
    if (deps.backend === 'postgres') {
      await sql`select pg_advisory_xact_lock(${ADMIN_LOCK_ID})`.execute(trx);
    }
    const user = await sys.users.findById(id);
    if (!user) throw new ApiError('not_found', 'User not found');

    const removingAdmin =
      user.role === 'admin' &&
      (patch.status === 'disabled' ||
        patch.status === 'pending_deletion' ||
        patch.role === 'user');
    if (removingAdmin) {
      assertNotLastAdmin(await sys.users.countActiveAdmins());
    }

    const updated = await sys.users.update(id, {
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.status === 'pending_deletion' ? { deletionRequestedAt: deps.clock.now() } : {}),
      ...(patch.role !== undefined ? { role: patch.role } : {}),
    });
    if (!updated) throw new ApiError('not_found', 'User not found');

    // Locking a user out (disabled/pending_deletion) kills their sessions and PATs.
    if (updated.status !== 'active') {
      await sys.sessions.deleteByUser(id);
      await sys.apiTokens.revokeByUser(id);
    }
    return adminUserDto(updated);
  });
}

export async function deleteUser(deps: Deps, id: string): Promise<void> {
  await deps.db.transaction().execute(async (trx) => {
    const sys = systemRepos(trx);
    if (deps.backend === 'postgres') {
      await sql`select pg_advisory_xact_lock(${ADMIN_LOCK_ID})`.execute(trx);
    }
    const user = await sys.users.findById(id);
    if (!user) throw new ApiError('not_found', 'User not found');
    if (user.role === 'admin' && user.status === 'active') {
      assertNotLastAdmin(await sys.users.countActiveAdmins());
    }
    await sys.users.hardDelete(id);
  });
}

export async function restoreUser(deps: Deps, id: string): Promise<AdminUserDTO> {
  const sys = systemRepos(deps.db);
  const user = await sys.users.findById(id);
  if (!user) throw new ApiError('not_found', 'User not found');
  if (user.status !== 'pending_deletion') {
    throw new ApiError('conflict', 'User is not pending deletion');
  }
  const updated = await sys.users.update(id, {
    status: 'active',
    deletionRequestedAt: null,
  });
  if (!updated) throw new ApiError('not_found', 'User not found');
  return adminUserDto(updated);
}

export async function createResetLink(
  deps: Deps,
  id: string,
): Promise<{ url: string; expiresAt: number }> {
  return deps.db.transaction().execute(async (trx) => {
    const sys = systemRepos(trx);
    const user = await sys.users.findById(id);
    if (!user) throw new ApiError('not_found', 'User not found');
    const now = deps.clock.now();
    // A fresh link invalidates every earlier unused one for the same user.
    await sys.passwordResets.invalidateForUser(user.id, now);
    const token = randomToken(32);
    await sys.passwordResets.insert({
      id: newId(),
      userId: user.id,
      tokenHash: sha256Hex(token),
      expiresAt: now + RESET_TTL_MS,
    });
    return {
      url: `${deps.config.publicUrl}/reset/${token}`,
      expiresAt: now + RESET_TTL_MS,
    };
  });
}

export interface InviteRow {
  id: string;
  url: string | null;
  createdAt: number;
  expiresAt: number | null;
  usedAt: number | null;
  revokedAt: number | null;
  usedBy: string | null;
}

export async function listInvites(deps: Deps): Promise<InviteRow[]> {
  const invites = await systemRepos(deps.db).invites.list();
  // The raw token is never stored — the accept URL is shown exactly once, at
  // creation. The list exposes status and expiry only.
  return invites.map((i) => ({
    id: i.id,
    url: null,
    createdAt: i.createdAt,
    expiresAt: i.expiresAt,
    usedAt: i.usedAt,
    revokedAt: i.revokedAt,
    usedBy: i.usedBy,
  }));
}

export async function createInvite(deps: Deps, expiresIn: '24h' | '7d' | 'never', adminId: string): Promise<{ url: string }> {
  const sys = systemRepos(deps.db);
  const token = randomToken(32);
  const ttl = INVITE_TTL[expiresIn];
  const expiresAt = ttl != null ? deps.clock.now() + ttl : null;
  await sys.invites.insert({
    id: newId(),
    tokenHash: sha256Hex(token),
    createdBy: adminId,
    ...(expiresAt != null ? { expiresAt } : {}),
  });
  return { url: `${deps.config.publicUrl}/invite/${token}` };
}

export async function deleteInvite(deps: Deps, id: string): Promise<void> {
  await systemRepos(deps.db).invites.delete(id);
}

/** Startup cleanup: drop legacy plaintext `invite_token:*` kv entries. */
export async function purgeInviteTokenKv(deps: Deps): Promise<void> {
  await systemRepos(deps.db).instanceKv.deleteByPrefix(INVITE_TOKEN_KV_PREFIX);
}

export async function getInstanceAdmin(
  deps: Deps,
  backend: 'sqlite' | 'postgres',
  location: string,
): Promise<AdminInstanceDTO> {
  const kv = systemRepos(deps.db).instanceKv;
  const [name, mode] = await Promise.all([kv.get('instance_name'), kv.get('registration_mode')]);
  return {
    dbBackend: backend,
    dbLocation: location,
    version: VERSION,
    name: name ?? '',
    registrationMode: (mode as RegistrationMode) ?? 'invite',
  };
}

export async function patchInstanceAdmin(
  deps: Deps,
  backend: 'sqlite' | 'postgres',
  location: string,
  patch: { registrationMode?: RegistrationMode; name?: string },
): Promise<AdminInstanceDTO> {
  const kv = systemRepos(deps.db).instanceKv;
  if (patch.registrationMode !== undefined) {
    await kv.set('registration_mode', patch.registrationMode);
  }
  if (patch.name !== undefined) {
    await kv.set('instance_name', patch.name);
  }
  return getInstanceAdmin(deps, backend, location);
}