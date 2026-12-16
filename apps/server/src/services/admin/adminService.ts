import { ApiError, newId, type AdminInstanceDTO, type AdminUserDTO, type RegistrationMode } from '@prime/contracts';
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

/** Count of currently active admins. */
async function activeAdminCount(deps: Deps): Promise<number> {
  const users = await systemRepos(deps.db).users.list();
  return users.filter((u) => u.role === 'admin' && u.status === 'active').length;
}

/** Block removing the last active admin. */
async function assertNotLastAdmin(deps: Deps, target: UserDomain): Promise<void> {
  if (target.role !== 'admin' || target.status !== 'active') return;
  if ((await activeAdminCount(deps)) <= 1) {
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
  const sys = systemRepos(deps.db);
  const user = await sys.users.findById(id);
  if (!user) throw new ApiError('not_found', 'User not found');

  const removingAdmin =
    user.role === 'admin' &&
    (patch.status === 'disabled' ||
      patch.status === 'pending_deletion' ||
      patch.role === 'user');
  if (removingAdmin) await assertNotLastAdmin(deps, user);

  const updated = await sys.users.update(id, {
    ...(patch.status !== undefined ? { status: patch.status } : {}),
    ...(patch.role !== undefined ? { role: patch.role } : {}),
  });
  if (!updated) throw new ApiError('not_found', 'User not found');
  return adminUserDto(updated);
}

export async function deleteUser(deps: Deps, id: string): Promise<void> {
  const sys = systemRepos(deps.db);
  const user = await sys.users.findById(id);
  if (!user) throw new ApiError('not_found', 'User not found');
  if (user.role === 'admin' && user.status === 'active') {
    await assertNotLastAdmin(deps, user);
  }
  await sys.users.hardDelete(id);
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
  const sys = systemRepos(deps.db);
  const user = await sys.users.findById(id);
  if (!user) throw new ApiError('not_found', 'User not found');
  const token = randomToken(32);
  await sys.passwordResets.insert({
    id: newId(),
    userId: user.id,
    tokenHash: sha256Hex(token),
    expiresAt: deps.clock.now() + RESET_TTL_MS,
  });
  return {
    url: `${deps.config.publicUrl}/reset/${token}`,
    expiresAt: deps.clock.now() + RESET_TTL_MS,
  };
}

export interface InviteRow {
  id: string;
  url: string;
  createdAt: number;
  expiresAt: number | null;
  usedAt: number | null;
  revokedAt: number | null;
  usedBy: string | null;
}

const INVITE_TOKEN_KV = (id: string) => `invite_token:${id}`;

export async function listInvites(deps: Deps): Promise<InviteRow[]> {
  const sys = systemRepos(deps.db);
  const invites = await sys.invites.list();
  const rows: InviteRow[] = [];
  for (const i of invites) {
    // The raw token isn't stored on the invite row (only its sha256); keep it
    // in instance_kv so the admin list can reconstruct a working accept URL.
    const raw = await sys.instanceKv.get(INVITE_TOKEN_KV(i.id));
    rows.push({
      id: i.id,
      url: `${deps.config.publicUrl}/invite/${raw ?? ''}`,
      createdAt: i.createdAt,
      expiresAt: i.expiresAt,
      usedAt: i.usedAt,
      revokedAt: i.revokedAt,
      usedBy: i.usedBy,
    });
  }
  return rows;
}

export async function createInvite(deps: Deps, expiresIn: '24h' | '7d' | 'never', adminId: string): Promise<{ url: string }> {
  const sys = systemRepos(deps.db);
  const token = randomToken(32);
  const ttl = INVITE_TTL[expiresIn];
  const expiresAt = ttl != null ? deps.clock.now() + ttl : null;
  const invite = await sys.invites.insert({
    id: newId(),
    tokenHash: sha256Hex(token),
    createdBy: adminId,
    ...(expiresAt != null ? { expiresAt } : {}),
  });
  await sys.instanceKv.set(INVITE_TOKEN_KV(invite.id), token);
  return { url: `${deps.config.publicUrl}/invite/${token}` };
}

export async function deleteInvite(deps: Deps, id: string): Promise<void> {
  const sys = systemRepos(deps.db);
  await sys.invites.delete(id);
  await sys.instanceKv.delete(INVITE_TOKEN_KV(id));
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