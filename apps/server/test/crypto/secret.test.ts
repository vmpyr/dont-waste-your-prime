import { describe, expect, it } from 'vitest';
import { Buffer } from 'node:buffer';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestDb } from '../harness.ts';
import { systemRepos } from '../../src/repos/index.ts';
import {
  SECRET_FINGERPRINT_KV,
  checkSecretFingerprint,
  ensureSecretKey,
  secretFingerprint,
} from '../../src/crypto/secret.ts';

const noLog = { warn: () => undefined, error: () => undefined };

describe('secret key fingerprint', () => {
  it('stores the fingerprint on first boot and flags later mismatches', async () => {
    const t = await createTestDb();
    const dir = mkdtempSync(join(tmpdir(), 'prime-fp-'));
    try {
      const keys1 = ensureSecretKey({ dataDir: dir });
      const errors: string[] = [];
      await checkSecretFingerprint(t.db, keys1, {
        warn: () => undefined,
        error: (m) => errors.push(m),
      });
      expect(errors).toEqual([]);
      expect(await systemRepos(t.db).instanceKv.get(SECRET_FINGERPRINT_KV)).toBe(
        secretFingerprint(keys1),
      );

      const keys2 = ensureSecretKey({
        secretKey: Buffer.alloc(32, 9).toString('base64'),
        dataDir: dir,
      });
      await checkSecretFingerprint(t.db, keys2, {
        warn: () => undefined,
        error: (m) => errors.push(m),
      });
      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatch(/secret key changed/);
    } finally {
      await t.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('matches the stored fingerprint for the same key', async () => {
    const t = await createTestDb();
    try {
      const keys = ensureSecretKey({
        secretKey: Buffer.alloc(32, 3).toString('base64'),
        dataDir: '/tmp',
      });
      const errors: string[] = [];
      await checkSecretFingerprint(t.db, keys, noLog);
      await checkSecretFingerprint(t.db, keys, {
        warn: () => undefined,
        error: (m) => errors.push(m),
      });
      expect(errors).toEqual([]);
    } finally {
      await t.close();
    }
  });
});
