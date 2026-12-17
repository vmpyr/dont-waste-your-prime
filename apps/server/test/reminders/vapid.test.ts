import { afterEach, describe, expect, it } from 'vitest';
import { aesEncrypt } from '../../src/crypto/aesgcm.ts';
import { repos, systemRepos } from '../../src/repos/index.ts';
import { createTestApp, type TestApp } from '../app.ts';
import { createUser } from './helpers.ts';
import {
  ensureVapidKeys,
  resetVapidCache,
  vapidSubjectFrom,
} from '../../src/services/notify/vapid.ts';

const VAPID_PUBLIC = 'vapid_public';
const VAPID_PRIVATE = 'vapid_private';

let t: TestApp;

afterEach(async () => {
  await t?.close();
  resetVapidCache();
});

describe('vapid keys', () => {
  it('generates once, caches, and reuses the stored pair', async () => {
    t = await createTestApp();
    resetVapidCache();
    const first = await ensureVapidKeys(t.deps.db, t.deps.keys);
    expect(first.publicKey.length).toBeGreaterThan(16);
    expect(first.privateKey.length).toBeGreaterThan(16);
    const second = await ensureVapidKeys(t.deps.db, t.deps.keys);
    expect(second).toEqual(first);
    expect(await systemRepos(t.deps.db).instanceKv.get(VAPID_PUBLIC)).toBe(first.publicKey);
  });

  it('regenerates and drops web-push channels when the private key cannot be decrypted', async () => {
    t = await createTestApp();
    const userId = await createUser(t, 'vapid@example.com', { timezone: 'UTC' });
    const wrongKey = Buffer.alloc(32, 42);
    await systemRepos(t.deps.db).instanceKv.set(VAPID_PUBLIC, 'old-pub');
    await systemRepos(t.deps.db).instanceKv.set(VAPID_PRIVATE, aesEncrypt('old-priv', wrongKey));
    const push = await repos({ db: t.deps.db, userId }).notificationChannels.insert({
      kind: 'webpush',
      name: 'old sub',
      config: aesEncrypt(
        JSON.stringify({
          deviceName: 'x',
          subscription: {
            endpoint: 'https://push.example.com/1',
            keys: { p256dh: 'a', auth: 'b' },
          },
        }),
        t.deps.keys.aesKey,
      ),
    });
    resetVapidCache();

    const warnings: string[] = [];
    const logger = {
      warn: (m: unknown) => warnings.push(String(m)),
      error: () => undefined,
    } as unknown as import('pino').Logger;
    const result = await ensureVapidKeys(t.deps.db, t.deps.keys, { logger });
    expect(result.publicKey).not.toBe('old-pub');
    expect(await systemRepos(t.deps.db).instanceKv.get(VAPID_PUBLIC)).toBe(result.publicKey);
    expect(warnings.some((w) => w.includes('regenerating'))).toBe(true);
    // Old subscriptions are invalid under the new key → channels removed.
    expect(await repos({ db: t.deps.db, userId }).notificationChannels.find(push.id)).toBeNull();
  });

  it('derives the subject from PRIME_PUBLIC_URL host, overridable', async () => {
    t = await createTestApp();
    expect(vapidSubjectFrom('https://prime.example.com')).toBe('mailto:admin@prime.example.com');
    expect(vapidSubjectFrom('http://localhost:8080')).toBe('mailto:admin@localhost');
    expect(vapidSubjectFrom('not a url')).toBe('mailto:admin@localhost');
    expect(vapidSubjectFrom('https://x.example', 'mailto:ops@example.com')).toBe(
      'mailto:ops@example.com',
    );
  });
});
