import { describe, expect, it } from 'vitest';
import { aesDecrypt, aesEncrypt } from '../src/crypto/aesgcm.ts';
import { signActionToken, verifyActionToken } from '../src/crypto/hmac.ts';
import { deriveSubkey, ensureSecretKey } from '../src/crypto/secret.ts';
import {
  PAT_PREFIX,
  base32Encode,
  generatePat,
  randomToken,
  sha256Hex,
} from '../src/crypto/tokens.ts';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';

describe('tokens', () => {
  it('randomToken is 32-byte base64url', () => {
    const t = randomToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(t.length).toBe(43);
    expect(randomToken()).not.toBe(t);
  });

  it('sha256Hex is deterministic and 64 hex chars', () => {
    expect(sha256Hex('abc')).toBe(sha256Hex('abc'));
    expect(sha256Hex('abc')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('generates prime_pat_<32 base32> with hash and prefix', () => {
    const pat = generatePat();
    expect(pat.token.startsWith(PAT_PREFIX)).toBe(true);
    const secret = pat.token.slice(PAT_PREFIX.length);
    expect(secret.length).toBe(52); // 32 bytes → 52 base32 chars
    expect(secret).toMatch(/^[A-Z2-7]+$/);
    expect(pat.prefix).toBe(`${PAT_PREFIX}${secret.slice(0, 8)}`);
    expect(pat.tokenHash).toBe(sha256Hex(pat.token));
  });

  it('base32Encode round-trips known bytes', () => {
    // 0x00 → "AA", 0xff → "74"
    expect(base32Encode(Buffer.from([0]))).toBe('AA');
    expect(base32Encode(Buffer.from([0xff]))).toBe('74');
  });
});

describe('hmac action tokens', () => {
  const key = Buffer.from('k'.repeat(32));
  it('signs and verifies within expiry', () => {
    const token = signActionToken(
      { uid: 'u1', nid: 'n1', action: 'snooze_10m', exp: Date.now() + 60_000, nonce: 'n1' },
      key,
    );
    const p = verifyActionToken(token, key, Date.now());
    expect(p).not.toBeNull();
    expect(p?.uid).toBe('u1');
    expect(p?.action).toBe('snooze_10m');
    expect(p?.nonce).toBe('n1');
  });

  it('rejects expired tokens and wrong keys', () => {
    const token = signActionToken(
      { uid: 'u', nid: 'n', action: 'start_timer', exp: 1000, nonce: 'n' },
      key,
    );
    expect(verifyActionToken(token, key, 2000)).toBeNull();
    expect(verifyActionToken(token, Buffer.from('x'.repeat(32)), 500)).toBeNull();
    expect(verifyActionToken('garbage', key, 1)).toBeNull();
  });
});

describe('aes-gcm', () => {
  const key = Buffer.from('a'.repeat(32));
  it('round-trips and is non-deterministic', () => {
    const ct1 = aesEncrypt('{"a":1}', key);
    const ct2 = aesEncrypt('{"a":1}', key);
    expect(ct1).not.toBe(ct2);
    expect(aesDecrypt(ct1, key)).toBe('{"a":1}');
  });

  it('throws on tampering', () => {
    const ct = aesEncrypt('secret', key);
    const flipped = Buffer.from(ct, 'base64url');
    const last = flipped.length - 1;
    flipped[last] = (flipped[last] ?? 0) ^ 0xff;
    expect(() => aesDecrypt(flipped.toString('base64url'), key)).toThrow();
  });
});

describe('secret key derivation', () => {
  it('uses PRIME_SECRET_KEY when provided', () => {
    const keys = ensureSecretKey({
      secretKey: Buffer.from('0123456789abcdef0123456789abcdef').toString('base64'),
      dataDir: '/tmp',
    });
    expect(keys.hmacKey.length).toBe(32);
    expect(keys.aesKey.length).toBe(32);
  });

  it('rejects weak or wrongly sized PRIME_SECRET_KEY values', () => {
    const cases = [
      'changeme',
      '!!!!',
      Buffer.from('short').toString('base64'),
      Buffer.alloc(16).toString('base64'),
      'not-base64!',
    ];
    for (const value of cases) {
      expect(() => ensureSecretKey({ secretKey: value, dataDir: '/tmp' })).toThrow(
        /exactly 32 bytes/,
      );
    }
  });

  it('accepts a hex-encoded 32-byte key', () => {
    const hex = Buffer.alloc(32, 7).toString('hex');
    const keys = ensureSecretKey({ secretKey: hex, dataDir: '/tmp' });
    expect(keys.hmacKey.length).toBe(32);
  });

  it('generates a 0600 secret.key file and reuses it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'prime-secret-'));
    try {
      const k1 = ensureSecretKey({ dataDir: dir });
      const file = join(dir, 'secret.key');
      expect(readFileSync(file, 'utf8').trim().length).toBeGreaterThan(0);
      const k2 = ensureSecretKey({ dataDir: dir });
      expect(k1.hmacKey.equals(k2.hmacKey)).toBe(true);
      expect(k1.aesKey.equals(k2.aesKey)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects a truncated secret.key file with a clear error', () => {
    const dir = mkdtempSync(join(tmpdir(), 'prime-secret-'));
    try {
      writeFileSync(join(dir, 'secret.key'), '!!!!', { mode: 0o600 });
      expect(() => ensureSecretKey({ dataDir: dir })).toThrow(/exactly 32 bytes/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fixes looser secret.key permissions and warns', () => {
    const dir = mkdtempSync(join(tmpdir(), 'prime-secret-'));
    try {
      const file = join(dir, 'secret.key');
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, Buffer.alloc(32).toString('base64'), { mode: 0o644 });
      const warnings: string[] = [];
      const keys = ensureSecretKey(
        { dataDir: dir },
        { warn: (m) => warnings.push(m), error: () => undefined },
      );
      expect(keys.hmacKey.length).toBe(32);
      expect(warnings.some((w) => w.includes('600'))).toBe(true);
      expect((statSync(file).mode & 0o777).toString(8)).toBe('600');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('deriveSubkey produces distinct fixed-length keys', () => {
    const master = Buffer.from('m'.repeat(32));
    const a = deriveSubkey(master, 'prime:hmac');
    const b = deriveSubkey(master, 'prime:aesgcm');
    expect(a.equals(b)).toBe(false);
    expect(a.length).toBe(32);
    expect(deriveSubkey(master, 'prime:hmac').equals(a)).toBe(true);
  });
});
