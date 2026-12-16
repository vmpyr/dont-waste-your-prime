import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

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

/**
 * Resolve the master secret: `PRIME_SECRET_KEY` if set, else the on-disk
 * `secret.key` (32 random bytes, base64, mode 0600) generated once into
 * `dataDir`. Returns purpose-derived subkeys.
 */
export function ensureSecretKey(cfg: SecretConfig): DerivedKeys {
  let master: Buffer;
  if (cfg.secretKey != null && cfg.secretKey !== '') {
    master = Buffer.from(cfg.secretKey, 'base64');
  } else {
    const file = join(cfg.dataDir, 'secret.key');
    if (existsSync(file)) {
      master = Buffer.from(readFileSync(file, 'utf8').trim(), 'base64');
    } else {
      master = randomBytes(32);
      mkdirSync(cfg.dataDir, { recursive: true });
      writeFileSync(file, master.toString('base64'), { mode: 0o600 });
    }
  }
  return {
    hmacKey: deriveSubkey(master, 'prime:hmac'),
    aesKey: deriveSubkey(master, 'prime:aesgcm'),
  };
}