import { timingSafeEqual, createHash } from 'node:crypto';
import { randomToken, sha256Hex } from '../../crypto/tokens.ts';
import { systemRepos } from '../../repos/index.ts';
import type { Deps } from '../context.ts';

const SETUP_TOKEN_KV = 'setup_token_hash';

/** Deterministic code for local development/tests — env var wins in E2E. */
const TEST_SETUP_TOKEN = 'prime-test-setup';

function hashOf(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

/**
 * Boot-time setup-code provisioning. When the instance is not yet set up:
 * `PRIME_SETUP_TOKEN` wins, else (outside tests) a random code is generated,
 * its sha256 stored in instance_kv, and the plaintext logged once at warn.
 * Idempotent: the kv claim is insert-if-absent so restarts never rotate it.
 */
export async function ensureSetupToken(deps: Deps): Promise<void> {
  const sys = systemRepos(deps.db);
  if ((await sys.instanceKv.get('setup_done')) === '1') return;
  if ((await sys.instanceKv.get(SETUP_TOKEN_KV)) != null) return;

  const fromEnv = process.env.PRIME_SETUP_TOKEN;
  const token = fromEnv ?? (deps.config.nodeEnv === 'test' ? TEST_SETUP_TOKEN : randomToken(16));
  if (!(await sys.instanceKv.insertIfAbsent(SETUP_TOKEN_KV, sha256Hex(token)))) return;

  // Only log a code nobody set explicitly; env-provided and test codes are known.
  if (fromEnv == null && deps.config.nodeEnv !== 'test') {
    deps.logger.warn({ publicUrl: deps.config.publicUrl }, `Open ${deps.config.publicUrl}/setup and enter setup code: ${token}`);
  }
}

/** Timing-safe check of a submitted setup code against the stored hash. */
export async function verifySetupToken(deps: Deps, token: string): Promise<boolean> {
  const stored = await systemRepos(deps.db).instanceKv.get(SETUP_TOKEN_KV);
  if (stored == null) return false;
  const a = hashOf(token);
  const b = Buffer.from(stored, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}