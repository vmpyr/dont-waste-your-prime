import { hash, verify } from '@node-rs/argon2';
import {
  ApiError,
  DEFAULT_SETTINGS,
  type MeResponse,
  type UserDTO,
} from '@prime/contracts';
import { sha256Hex, randomToken } from '../../crypto/tokens.ts';
import { repos, systemRepos } from '../../repos/index.ts';
import type { UserDomain } from '../../repos/system.ts';
import type { Deps } from '../context.ts';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export async function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON);
}

export async function verifyPassword(hashValue: string, password: string): Promise<boolean> {
  return verify(hashValue, password);
}

function userToDto(u: UserDomain): UserDTO {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    status: u.status,
    avatarColor: u.avatarColor,
    createdAt: u.createdAt,
    lastActiveAt: u.lastActiveAt,
  };
}

/** Current user + settings (settings row is seeded at creation). */
export async function meOf(deps: Deps, userId: string): Promise<MeResponse> {
  const settings = await repos({ db: deps.db, userId }).settings.get();
  const user = await systemRepos(deps.db).users.findById(userId);
  if (!user) throw new ApiError('unauthenticated', 'User not found');
  return { user: userToDto(user), settings };
}

/** Update own profile (name, avatar color); email is read-only. */
export async function patchMe(
  deps: Deps,
  userId: string,
  patch: { name?: string; avatarColor?: string },
): Promise<MeResponse> {
  const sys = systemRepos(deps.db);
  const user = await sys.users.findById(userId);
  if (!user) throw new ApiError('unauthenticated', 'User not found');
  const update: Parameters<typeof sys.users.update>[1] = {};
  if (patch.name !== undefined) update.name = patch.name;
  if (patch.avatarColor !== undefined) update.avatarColor = patch.avatarColor;
  const updated = (await sys.users.update(userId, update)) ?? user;
  const settings = await repos({ db: deps.db, userId }).settings.get();
  return { user: userToDto(updated), settings };
}

function buildMe(user: UserDomain, settings: MeResponse['settings']): MeResponse {
  return { user: userToDto(user), settings };
}

export interface SessionResult {
  token: string;
  me: MeResponse;
}

async function createSession(deps: Deps, userId: string, userAgent?: string): Promise<string> {
  const token = randomToken(32);
  await systemRepos(deps.db).sessions.insert({
    id: sha256Hex(token),
    userId,
    expiresAt: deps.clock.now() + SESSION_TTL_MS,
    userAgent: userAgent ?? null,
  });
  return token;
}

// ---- throttling ----

interface ThrottleResult {
  allowed: boolean;
  retryAfterSec?: number;
}

async function checkThrottle(deps: Deps, key: string): Promise<ThrottleResult> {
  const sys = systemRepos(deps.db);
  const entry = await sys.authThrottle.get(key);
  if (entry && entry.nextAllowedAt > deps.clock.now()) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.nextAllowedAt - deps.clock.now()) / 1000) };
  }
  return { allowed: true };
}

async function recordFailure(deps: Deps, key: string): Promise<void> {
  const sys = systemRepos(deps.db);
  const entry = await sys.authThrottle.get(key);
  const failures = (entry?.failures ?? 0) + 1;
  let nextAllowedAt = 0;
  if (failures > 5) {
    const delaySec = Math.min(2 ** (failures - 5), 60);
    nextAllowedAt = deps.clock.now() + delaySec * 1000;
  }
  await sys.authThrottle.upsert(key, failures, nextAllowedAt);
}

async function resetThrottle(deps: Deps, key: string): Promise<void> {
  await systemRepos(deps.db).authThrottle.delete(key);
}

function throttleKey(ip: string, salt: string): string {
  return sha256Hex(`${ip}|${salt}`);
}

function genericAuthError(): ApiError {
  return new ApiError('unauthenticated', 'Invalid email or password');
}

// ---- flows ----

export async function login(deps: Deps, ip: string, email: string, password: string, userAgent?: string): Promise<SessionResult> {
  const key = throttleKey(ip, email.toLowerCase());
  const throttle = await checkThrottle(deps, key);
  if (!throttle.allowed) {
    throw new ApiError('rate_limited', 'Too many attempts', { retryAfter: throttle.retryAfterSec });
  }
  const sys = systemRepos(deps.db);
  const user = await sys.users.findByEmail(email);
  if (!user || !(await verifyPassword(user.passwordHash, password))) {
    await recordFailure(deps, key);
    throw genericAuthError();
  }
  if (user.status === 'disabled') {
    throw new ApiError('forbidden', 'This account is disabled');
  }
  if (user.status === 'pending_deletion') {
    throw new ApiError(
      'forbidden',
      'This account is scheduled for deletion. Ask your admin to restore it.',
    );
  }
  await resetThrottle(deps, key);
  const settings = await meOf(deps, user.id).then((m) => m.settings);
  const token = await createSession(deps, user.id, userAgent);
  return { token, me: buildMe(user, settings) };
}

export async function logout(deps: Deps, sessionId?: string): Promise<void> {
  if (!sessionId) return;
  await systemRepos(deps.db).sessions.deleteById(sessionId);
}

export async function setup(
  deps: Deps,
  body: { admin: { name: string; email: string; password: string }; instanceName: string; registrationMode: 'invite' | 'open' | 'closed' },
  userAgent?: string,
): Promise<SessionResult> {
  const sys = systemRepos(deps.db);
  if ((await sys.instanceKv.get('setup_done')) === '1') {
    throw new ApiError('conflict', 'Instance is already set up');
  }
  const passwordHash = await hashPassword(body.admin.password);
  const user = await sys.users.insert({
    email: body.admin.email,
    name: body.admin.name,
    passwordHash,
    role: 'admin',
  });
  await sys.instanceKv.set('setup_done', '1');
  await sys.instanceKv.set('instance_name', body.instanceName);
  await sys.instanceKv.set('registration_mode', body.registrationMode);
  const settings = await seedSettings(deps, user.id);
  const token = await createSession(deps, user.id, userAgent);
  return { token, me: buildMe(user, settings) };
}

async function seedSettings(deps: Deps, userId: string) {
  return repos({ db: deps.db, userId }).settings.update(DEFAULT_SETTINGS);
}

export async function register(
  deps: Deps,
  ip: string,
  body: { name: string; email: string; password: string },
  userAgent?: string,
): Promise<SessionResult> {
  const sys = systemRepos(deps.db);
  const mode = (await sys.instanceKv.get('registration_mode')) ?? 'invite';
  if (mode !== 'open') {
    throw new ApiError('registration_closed', 'Registration is closed');
  }
  const key = throttleKey(ip, body.email.toLowerCase());
  const throttle = await checkThrottle(deps, key);
  if (!throttle.allowed) {
    throw new ApiError('rate_limited', 'Too many attempts', { retryAfter: throttle.retryAfterSec });
  }
  const passwordHash = await hashPassword(body.password);
  try {
    const user = await sys.users.insert({
      email: body.email,
      name: body.name,
      passwordHash,
    });
    await resetThrottle(deps, key);
    const settings = await seedSettings(deps, user.id);
    const token = await createSession(deps, user.id, userAgent);
    return { token, me: buildMe(user, settings) };
  } catch {
    await recordFailure(deps, key);
    throw genericAuthError();
  }
}

export interface InviteLookup {
  valid: boolean;
  inviterName: string | null;
  instanceName: string;
}

export async function inviteInfo(deps: Deps, token: string): Promise<InviteLookup> {
  const sys = systemRepos(deps.db);
  const invite = await sys.invites.findByTokenHash(sha256Hex(token));
  const instanceName = (await sys.instanceKv.get('instance_name')) ?? '';
  if (!invite || !isInviteUsable(deps, invite)) {
    return { valid: false, inviterName: null, instanceName };
  }
  const inviter = await sys.users.findById(invite.createdBy);
  return { valid: true, inviterName: inviter?.name ?? null, instanceName };
}

function isInviteUsable(deps: Deps, invite: { expiresAt: number | null; usedAt: number | null; revokedAt: number | null } | null): boolean {
  if (!invite) return false;
  if (invite.usedAt != null || invite.revokedAt != null) return false;
  if (invite.expiresAt != null && invite.expiresAt <= deps.clock.now()) return false;
  return true;
}

export async function acceptInvite(
  deps: Deps,
  ip: string,
  token: string,
  body: { name: string; email: string; password: string },
  userAgent?: string,
): Promise<SessionResult> {
  const sys = systemRepos(deps.db);
  const invite = await sys.invites.findByTokenHash(sha256Hex(token));
  if (!invite || !isInviteUsable(deps, invite)) {
    throw new ApiError('token_invalid', 'This invite is invalid or has expired');
  }
  const key = throttleKey(ip, `invite:${sha256Hex(token)}`);
  const throttle = await checkThrottle(deps, key);
  if (!throttle.allowed) {
    throw new ApiError('rate_limited', 'Too many attempts', { retryAfter: throttle.retryAfterSec });
  }
  const passwordHash = await hashPassword(body.password);
  try {
    const user = await sys.users.insert({
      email: body.email,
      name: body.name,
      passwordHash,
    });
    await sys.invites.update(invite.id, { usedAt: deps.clock.now(), usedBy: body.email });
    await sys.instanceKv.delete(`invite_token:${invite.id}`);
    const settings = await seedSettings(deps, user.id);
    const token2 = await createSession(deps, user.id, userAgent);
    return { token: token2, me: buildMe(user, settings) };
  } catch {
    await recordFailure(deps, key);
    throw genericAuthError();
  }
}

export async function resetInfo(deps: Deps, token: string): Promise<{ valid: boolean }> {
  const sys = systemRepos(deps.db);
  const reset = await sys.passwordResets.findByTokenHash(sha256Hex(token));
  if (!reset || reset.usedAt != null || reset.expiresAt <= deps.clock.now()) {
    return { valid: false };
  }
  return { valid: true };
}

export async function resetPassword(deps: Deps, token: string, password: string): Promise<void> {
  const sys = systemRepos(deps.db);
  const reset = await sys.passwordResets.findByTokenHash(sha256Hex(token));
  if (!reset || reset.usedAt != null || reset.expiresAt <= deps.clock.now()) {
    throw new ApiError('token_invalid', 'This reset link is invalid or has expired');
  }
  const passwordHash = await hashPassword(password);
  await sys.users.update(reset.userId, { passwordHash });
  await sys.passwordResets.markUsed(reset.id, deps.clock.now());
  // revoke all sessions so the user re-authenticates.
  await sys.sessions.deleteByUser(reset.userId);
}

export async function changePassword(
  deps: Deps,
  userId: string,
  current: string,
  next: string,
): Promise<string> {
  const sys = systemRepos(deps.db);
  const user = await sys.users.findById(userId);
  if (!user || !(await verifyPassword(user.passwordHash, current))) {
    throw new ApiError('forbidden', 'Current password is incorrect');
  }
  const passwordHash = await hashPassword(next);
  await sys.users.update(userId, { passwordHash });
  // revoke every session, then issue a fresh one so the caller stays logged in.
  await sys.sessions.deleteByUser(userId);
  return createSession(deps, userId);
}