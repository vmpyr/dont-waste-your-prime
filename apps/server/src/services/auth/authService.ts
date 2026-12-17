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
import { ensureSetupToken, verifySetupToken } from './setupToken.ts';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

// ---- throttling budgets ----
// Per-account attempts before lockout, and the per-IP budget that also covers
// mass signups. Delays grow exponentially and cap at 15 minutes.
const ACCOUNT_FREE = 6;
const IP_FREE = 20;
const MAX_DELAY_SEC = 15 * 60;

export async function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON);
}

export async function verifyPassword(hashValue: string, password: string): Promise<boolean> {
  return verify(hashValue, password);
}

// Precomputed argon2 hash verified against when the email has no account, so
// unknown-email logins take the same time as real ones (anti-enumeration).
let dummyHash: string | null = null;
async function dummyPasswordHash(): Promise<string> {
  if (!dummyHash) dummyHash = await hashPassword('prime-login-timing-equalizer');
  return dummyHash;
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
  const now = deps.clock.now();
  await systemRepos(deps.db).sessions.insert({
    id: sha256Hex(token),
    userId,
    expiresAt: now + SESSION_TTL_MS,
    userAgent: userAgent ?? null,
  });
  // Mark the user active right away: the per-request touch throttles to
  // every 5 minutes, so a freshly signed-in user would otherwise read
  // "never" in the admin list until the first throttle window passes.
  await systemRepos(deps.db).users.update(userId, { lastActiveAt: now });
  return token;
}

// ---- throttling ----

export interface ThrottleResult {
  allowed: boolean;
  retryAfterSec?: number;
}

interface ThrottleKey {
  key: string;
  free: number;
}

function throttleKey(ip: string, salt: string): string {
  return sha256Hex(`${ip}|${salt}`);
}

/** Per-account + per-IP buckets used by login and register. */
function authKeys(ip: string, accountSalt: string): ThrottleKey[] {
  return [
    { key: throttleKey(ip, accountSalt), free: ACCOUNT_FREE },
    { key: throttleKey(ip, 'ip-global'), free: IP_FREE },
  ];
}

/**
 * Reserve a failure slot on every bucket before the work starts (atomic check-
 * and-increment), so concurrent attempts can never exceed the budget; the
 * caller clears the buckets again on success.
 */
async function reserveThrottle(deps: Deps, buckets: ThrottleKey[]): Promise<ThrottleResult> {
  const sys = systemRepos(deps.db);
  const now = deps.clock.now();
  let retryAfterSec = 0;
  for (const { key, free } of buckets) {
    const res = await sys.authThrottle.reserve(key, now);
    if (res.locked) {
      retryAfterSec = Math.max(retryAfterSec, res.retryAfterSec ?? 1);
      continue;
    }
    const delaySec = res.failures > free ? Math.min(2 ** (res.failures - free), MAX_DELAY_SEC) : 0;
    if (delaySec > 0) {
      await sys.authThrottle.setNextAllowed(key, now + delaySec * 1000);
      retryAfterSec = Math.max(retryAfterSec, delaySec);
    }
  }
  return retryAfterSec > 0 ? { allowed: false, retryAfterSec } : { allowed: true };
}

function rateLimitedError(r: ThrottleResult): ApiError {
  return new ApiError('rate_limited', 'Too many attempts', { retryAfter: r.retryAfterSec });
}

async function clearBuckets(deps: Deps, keys: string[]): Promise<void> {
  const sys = systemRepos(deps.db);
  for (const key of keys) await sys.authThrottle.delete(key);
}

function genericAuthError(): ApiError {
  return new ApiError('unauthenticated', 'Invalid email or password');
}

// ---- flows ----

export async function login(deps: Deps, ip: string, email: string, password: string, userAgent?: string): Promise<SessionResult> {
  const buckets = authKeys(ip, email.toLowerCase());
  const throttle = await reserveThrottle(deps, buckets);
  if (!throttle.allowed) throw rateLimitedError(throttle);

  const sys = systemRepos(deps.db);
  const user = await sys.users.findByEmail(email);
  // Unknown emails verify against a dummy hash — both paths take the same time.
  const valid = await verifyPassword(user?.passwordHash ?? (await dummyPasswordHash()), password);
  if (!user || !valid) {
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
  await clearBuckets(deps, buckets.map((b) => b.key));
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
  ip: string,
  body: {
    admin: { name: string; email: string; password: string };
    instanceName: string;
    registrationMode: 'invite' | 'open' | 'closed';
    setupToken: string;
  },
  userAgent?: string,
): Promise<SessionResult> {
  await ensureSetupToken(deps);
  const throttle = await reserveThrottle(deps, [{ key: throttleKey(ip, 'setup'), free: ACCOUNT_FREE }]);
  if (!throttle.allowed) throw rateLimitedError(throttle);
  if (!(await verifySetupToken(deps, body.setupToken))) {
    throw new ApiError('forbidden', 'Invalid setup code');
  }

  const passwordHash = await hashPassword(body.admin.password);
  const user = await deps.db.transaction().execute(async (trx) => {
    const sys = systemRepos(trx);
    // Atomic claim: only the first transaction inserts `setup_done`.
    const claimed = await sys.instanceKv.insertIfAbsent('setup_done', '1');
    if (!claimed) throw new ApiError('conflict', 'Instance is already set up');
    const admin = await sys.users.insert({
      email: body.admin.email,
      name: body.admin.name,
      passwordHash,
      role: 'admin',
    });
    await sys.instanceKv.set('instance_name', body.instanceName);
    await sys.instanceKv.set('registration_mode', body.registrationMode);
    return admin;
  });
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
  const accountKey = throttleKey(ip, body.email.toLowerCase());
  const buckets = authKeys(ip, body.email.toLowerCase());
  const throttle = await reserveThrottle(deps, buckets);
  if (!throttle.allowed) throw rateLimitedError(throttle);

  const passwordHash = await hashPassword(body.password);
  let user: UserDomain;
  try {
    user = await sys.users.insert({
      email: body.email,
      name: body.name,
      passwordHash,
    });
  } catch {
    // Duplicate email / insert failure — the reserved slot already counts it.
    throw genericAuthError();
  }
  // Each signup counts toward the per-IP budget; only the email slot resets.
  await sys.authThrottle.delete(accountKey);
  const settings = await seedSettings(deps, user.id);
  const token = await createSession(deps, user.id, userAgent);
  return { token, me: buildMe(user, settings) };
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
  if (!invite) throw new ApiError('token_invalid', 'This invite is invalid or has expired');
  if (await sys.users.findByEmail(body.email)) {
    // A generic sign-in failure would be misleading here: the invite form
    // collects a fresh address, so a collision means the account already exists.
    throw new ApiError('conflict', 'An account with this email already exists');
  }
  const buckets = [
    { key: throttleKey(ip, `invite:${sha256Hex(token)}`), free: ACCOUNT_FREE },
    { key: throttleKey(ip, 'ip-global'), free: IP_FREE },
  ];
  const throttle = await reserveThrottle(deps, buckets);
  if (!throttle.allowed) throw rateLimitedError(throttle);

  const passwordHash = await hashPassword(body.password);
  let user: UserDomain;
  try {
    // Claim the invite atomically, then create the account — both in one
    // transaction so a concurrent accept can never mint a second account.
    user = await deps.db.transaction().execute(async (trx) => {
      const sysTx = systemRepos(trx);
      const claimed = await sysTx.invites.claim(invite.id, deps.clock.now(), body.email);
      if (!claimed) throw new ApiError('token_invalid', 'This invite is invalid or has expired');
      return sysTx.users.insert({
        email: body.email,
        name: body.name,
        passwordHash,
      });
    });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw genericAuthError();
  }
  const settings = await seedSettings(deps, user.id);
  const sessionToken = await createSession(deps, user.id, userAgent);
  return { token: sessionToken, me: buildMe(user, settings) };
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
  if (!reset) throw new ApiError('token_invalid', 'This reset link is invalid or has expired');
  const passwordHash = await hashPassword(password);
  await deps.db.transaction().execute(async (trx) => {
    const sysTx = systemRepos(trx);
    // Single-use claim: a second concurrent use finds the row already used.
    const claimed = await sysTx.passwordResets.claim(reset.id, deps.clock.now());
    if (!claimed) throw new ApiError('token_invalid', 'This reset link is invalid or has expired');
    await sysTx.users.update(reset.userId, { passwordHash });
    // New password → every session, PAT and outstanding reset link dies.
    await sysTx.sessions.deleteByUser(reset.userId);
    await sysTx.apiTokens.revokeByUser(reset.userId);
    await sysTx.passwordResets.invalidateForUser(reset.userId, deps.clock.now());
  });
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
  await deps.db.transaction().execute(async (trx) => {
    const sysTx = systemRepos(trx);
    await sysTx.users.update(userId, { passwordHash });
    // Every other session, every PAT and every outstanding reset link is revoked.
    await sysTx.sessions.deleteByUser(userId);
    await sysTx.apiTokens.revokeByUser(userId);
    await sysTx.passwordResets.invalidateForUser(userId, deps.clock.now());
  });
  // ...then issue a fresh session so the caller stays logged in.
  return createSession(deps, userId);
}