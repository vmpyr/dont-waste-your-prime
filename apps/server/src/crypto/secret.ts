import { createHmac, randomBytes } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  fsyncSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import type { Kysely } from 'kysely';
import type { Database } from '../db/schema.ts';
import { systemRepos } from '../repos/index.ts';

export interface DerivedKeys {
  /** HMAC subkey (action tokens, session tokens). */
  hmacKey: Buffer;
  /** AES-GCM subkey (encrypted column values). */
  aesKey: Buffer;
}

function hkdfExtract(ikm: Buffer, salt: Buffer): Buffer {
  return createHmac('sha256', salt).update(ikm).digest();
}

function hkdfExpand(prk: Buffer, info: Buffer, length: number): Buffer {
  const blocks: Buffer[] = [];
  let t = Buffer.alloc(0);
  let counter = 1;
  while (blocks.length * 32 < length) {
    t = createHmac('sha256', prk)
      .update(Buffer.concat([t, info, Buffer.from([counter])]))
      .digest();
    blocks.push(t);
    counter++;
  }
  return Buffer.concat(blocks).subarray(0, length);
}

/** HKDF-SHA256; derives an independent fixed-length subkey per purpose. */
export function deriveSubkey(master: Buffer, info: string, length = 32): Buffer {
  const prk = hkdfExtract(master, Buffer.alloc(32));
  return hkdfExpand(prk, Buffer.from(info, 'utf8'), length);
}

export interface SecretConfig {
  secretKey?: string;
  dataDir: string;
}

/** Where the boot-time fingerprint of the master key lives (instance_kv). */
export const SECRET_FINGERPRINT_KV = 'secret_key_fingerprint';

export type SecretLogger = { warn(msg: string): void; error(msg: string): void };

/** Decode strictly: base64 or hex, re-encoded round-trip, exactly 32 bytes. */
function decodeMaster(input: string, source: string): Buffer {
  const raw = input.trim();
  const candidates: Buffer[] = [];
  if (/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) {
    const b64 = Buffer.from(raw, 'base64');
    if (b64.toString('base64').replace(/=+$/, '') === raw.replace(/=+$/, '')) candidates.push(b64);
  }
  if (/^[0-9a-fA-F]+$/.test(raw)) {
    const hex = Buffer.from(raw, 'hex');
    if (hex.toString('hex') === raw.toLowerCase()) candidates.push(hex);
  }
  const master = candidates.find((b) => b.length === 32);
  if (!master) {
    throw new Error(
      `${source} must be base64 or hex encoding exactly 32 bytes (got ${raw.length} chars)`,
    );
  }
  return master;
}

/** Read master from `secret.key`, or create it atomically with mode 0600. */
function readOrCreateKeyFile(file: string, dir: string, log: SecretLogger): Buffer {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  let master: Buffer | null = null;
  try {
    master = decodeMaster(readFileSync(file, 'utf8'), `secret.key (${file})`);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  if (master == null) {
    const tmp = join(dir, `.secret.key.${process.pid}.${randomBytes(6).toString('hex')}`);
    const secret = randomBytes(32);
    const fd = openSync(tmp, 'wx', 0o600);
    try {
      writeFileSync(fd, `${secret.toString('base64')}\n`);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    try {
      // link fails with EEXIST if another process created the file first.
      linkSync(tmp, file);
    } catch {
      /* another process won — use theirs */
    } finally {
      rmSync(tmp, { force: true });
    }
    master = decodeMaster(readFileSync(file, 'utf8'), `secret.key (${file})`);
  }
  const mode = statSync(file).mode & 0o777;
  if (mode !== 0o600) {
    chmodSync(file, 0o600);
    log.warn(`secret.key permissions were ${mode.toString(8)}; fixed to 600`);
  }
  return master;
}

/**
 * Resolve the master secret: `PRIME_SECRET_KEY` if set, else the on-disk
 * `secret.key` (32 random bytes, base64, mode 0600) generated once into
 * `dataDir`. Returns purpose-derived subkeys. Throws when the key does not
 * decode to exactly 32 bytes.
 */
export function ensureSecretKey(cfg: SecretConfig, log: SecretLogger = console): DerivedKeys {
  let master: Buffer;
  if (cfg.secretKey != null && cfg.secretKey !== '') {
    master = decodeMaster(cfg.secretKey, 'PRIME_SECRET_KEY');
  } else {
    master = readOrCreateKeyFile(join(cfg.dataDir, 'secret.key'), cfg.dataDir, log);
  }
  return {
    hmacKey: deriveSubkey(master, 'prime:hmac'),
    aesKey: deriveSubkey(master, 'prime:aesgcm'),
  };
}

/** HMAC of a fixed label — stored on first boot to detect key changes. */
export function secretFingerprint(keys: DerivedKeys): string {
  return createHmac('sha256', keys.hmacKey).update('prime:secret-key-fingerprint:v1').digest('hex');
}

/**
 * Boot check: stores the fingerprint on first start; on later boots a mismatch
 * means the master key changed and encrypted channel configs / VAPID keys are
 * unreadable. Logs a clear error (the server keeps running; callers degrade).
 */
export async function checkSecretFingerprint(
  db: Kysely<Database>,
  keys: DerivedKeys,
  log: SecretLogger,
): Promise<void> {
  const kv = systemRepos(db).instanceKv;
  const stored = await kv.get(SECRET_FINGERPRINT_KV);
  const fp = secretFingerprint(keys);
  if (stored == null) {
    await kv.set(SECRET_FINGERPRINT_KV, fp);
    return;
  }
  if (stored !== fp) {
    log.error(
      'secret key changed since first boot (key fingerprint mismatch): encrypted channel ' +
        'configs and VAPID keys can no longer be decrypted. Restore the original ' +
        'PRIME_SECRET_KEY / secret.key to decrypt them.',
    );
  }
}
