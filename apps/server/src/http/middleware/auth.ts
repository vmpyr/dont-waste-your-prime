import type { Context } from 'hono';
import { getCookie } from 'hono/cookie';
import type { Role, UserStatus } from '@prime/contracts';
import { sha256Hex, PAT_PREFIX } from '../../crypto/tokens.ts';
import { systemRepos } from '../../repos/index.ts';
import type { Deps } from '../../services/context.ts';
import { systemStore } from '../../services/admin/systemStore.ts';
import { clientIp } from './ip.ts';

const SLIDE_INTERVAL_MS = 5 * 60 * 1000;
const SLIDING_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type AuthMethod = 'cookie' | 'pat' | 'none';

export interface Principal {
  method: AuthMethod;
  userId: string;
  role: Role;
  status: UserStatus;
  sessionId?: string;
  tokenId?: string;
  /** PAT scope, present only for bearer tokens. */
  tokenScope?: 'read' | 'rw';
}

export interface ResolvedAuth {
  principal: Principal | null;
  /** true when authenticated via the session cookie (drives CSRF checks). */
  viaCookie: boolean;
}

/**
 * Read an active session cookie (sliding 30-day expiry, last_seen_at throttled
 * to 5 min). Returns null when absent/expired.
 */
async function resolveCookie(deps: Deps, c: Context): Promise<Principal | null> {
  const raw = getCookie(c, 'prime_session');
  if (!raw) return null;
  const sys = systemRepos(deps.db);
  const session = await sys.sessions.findById(sha256Hex(raw));
  if (!session) return null;
  const now = deps.clock.now();
  if (session.expiresAt <= now) {
    await sys.sessions.deleteById(session.id);
    return null;
  }
  const user = await sys.users.findById(session.userId);
  if (!user) return null;
  // Non-active accounts are unauthenticated: their sessions are dead on arrival.
  if (user.status !== 'active') {
    await sys.sessions.deleteById(session.id);
    return null;
  }
  if (now - session.lastSeenAt >= SLIDE_INTERVAL_MS) {
    await sys.sessions.updateLastSeen(session.id, now);
    await systemStore(deps.db).session.extendExpiry(session.id, now + SLIDING_TTL_MS);
    await sys.users.update(user.id, { lastActiveAt: now });
  }
  return {
    method: 'cookie',
    userId: user.id,
    role: user.role,
    status: user.status,
    sessionId: session.id,
  };
}

/** Bearer PAT: `prime_pat_<base32>`, hashed for lookup; touch last_used_at. */
async function resolvePat(deps: Deps, c: Context): Promise<Principal | null> {
  const auth = c.req.header('authorization');
  const token = auth?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token || !token.startsWith(PAT_PREFIX)) return null;
  const sys = systemRepos(deps.db);
  const rec = await sys.apiTokens.findByTokenHash(sha256Hex(token));
  // Unknown/revoked tokens are treated as absent — on public endpoints they are
  // ignored entirely, and authenticated endpoints fail with "Authentication required".
  if (!rec || rec.revokedAt != null) return null;
  const user = await sys.users.findById(rec.userId);
  if (!user || user.status !== 'active') return null;
  await sys.apiTokens.touchLastUsed(rec.id, deps.clock.now());
  return {
    method: 'pat',
    userId: user.id,
    role: user.role,
    status: user.status,
    tokenId: rec.id,
    tokenScope: rec.scope,
  };
}

export async function resolveAuth(deps: Deps, c: Context): Promise<ResolvedAuth> {
  const cookie = await resolveCookie(deps, c);
  if (cookie) return { principal: cookie, viaCookie: true };
  const pat = await resolvePat(deps, c);
  if (pat) return { principal: pat, viaCookie: false };
  return { principal: null, viaCookie: false };
}

export { clientIp };
export type { UserDomain } from '../../repos/system.ts';