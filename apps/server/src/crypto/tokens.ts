import { createHash, randomBytes } from 'node:crypto';

/** Random opaque token, base64url. Used for ICS tokens, invite/reset tokens. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** SHA-256 hex digest — the stored form of every secret token. */
export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

export const PAT_PREFIX = 'prime_pat_';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** RFC 4648 base32 (no padding) — PAT secret is 32 random bytes. */
export function base32Encode(buf: Buffer): string {
  let out = '';
  let bits = 0;
  let value = 0;
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31] ?? '';
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31] ?? '';
  return out;
}

export interface Pat {
  /** Full `prime_pat_<32 base32>` secret — shown to the user once. */
  token: string;
  /** sha256 of the full token — the only stored form. */
  tokenHash: string;
  /** Fixed prefix + first 8 chars of the random part, for display. */
  prefix: string;
}

export function generatePat(): Pat {
  const secret = base32Encode(randomBytes(32));
  const token = `${PAT_PREFIX}${secret}`;
  return { token, tokenHash: sha256Hex(token), prefix: `${PAT_PREFIX}${secret.slice(0, 8)}` };
}