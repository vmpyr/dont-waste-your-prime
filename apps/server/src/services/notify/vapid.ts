import type { Kysely } from 'kysely';
import type { Logger } from 'pino';
import { generateVAPIDKeys, setVapidDetails } from 'web-push';
import type { Database } from '../../db/schema.ts';
import { aesDecrypt, aesEncrypt } from '../../crypto/aesgcm.ts';
import type { DerivedKeys } from '../../crypto/secret.ts';
import { systemRepos } from '../../repos/index.ts';

const VAPID_PUBLIC_KEY = 'vapid_public';
const VAPID_PRIVATE_KEY = 'vapid_private';

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

export interface VapidOptions {
  /** Contact for the push service; derived from PRIME_PUBLIC_URL when unset. */
  subject?: string;
  logger?: Logger;
}

/** `mailto:admin@<public-url-host>`; overridable via PRIME_VAPID_SUBJECT. */
export function vapidSubjectFrom(publicUrl: string, override?: string): string {
  if (override) return override;
  try {
    const host = new URL(publicUrl).hostname || 'localhost';
    return `mailto:admin@${host}`;
  } catch {
    return 'mailto:admin@localhost';
  }
}

let cached: VapidKeys | null = null;
let pending: Promise<VapidKeys> | null = null;

/**
 * VAPID keys live in instance_kv: public plain, private AES-GCM. Generated
 * once with insert-if-absent semantics (shared data dir), regenerated when the
 * stored private key can no longer be decrypted (secret key changed) — which
 * invalidates every web-push subscription, so those channels are dropped.
 */
export async function ensureVapidKeys(
  db: Kysely<Database>,
  keys: DerivedKeys,
  opts: VapidOptions = {},
): Promise<VapidKeys> {
  if (cached) return cached;
  if (!pending)
    pending = loadVapidKeys(db, keys, opts).finally(() => {
      pending = null;
    });
  return pending;
}

/** Test seam: reset the in-process cache between scenarios. */
export function resetVapidCache(): void {
  cached = null;
  pending = null;
}

async function loadVapidKeys(
  db: Kysely<Database>,
  keys: DerivedKeys,
  opts: VapidOptions,
): Promise<VapidKeys> {
  const kv = systemRepos(db).instanceKv;
  const subject = opts.subject ?? 'mailto:admin@localhost';
  const [pub, privEnc] = await Promise.all([kv.get(VAPID_PUBLIC_KEY), kv.get(VAPID_PRIVATE_KEY)]);
  if (pub != null && privEnc != null) {
    try {
      const privateKey = aesDecrypt(privEnc, keys.aesKey);
      cached = { publicKey: pub, privateKey };
      setVapidDetails(subject, pub, privateKey);
      return cached;
    } catch {
      opts.logger?.warn(
        'VAPID private key can no longer be decrypted (secret key changed); regenerating — existing web-push subscriptions are being removed',
      );
      await kv.delete(VAPID_PUBLIC_KEY);
      await kv.delete(VAPID_PRIVATE_KEY);
      await systemRepos(db).deleteAllWebpushChannels();
    }
  }
  // Generate + store first-writer-wins inside one transaction.
  const generated = generateVAPIDKeys();
  const candidatePub = generated.publicKey;
  const candidatePrivEnc = aesEncrypt(generated.privateKey, keys.aesKey);
  await db.transaction().execute(async (trx) => {
    const kvTrx = systemRepos(trx).instanceKv;
    await kvTrx.setIfAbsent(VAPID_PUBLIC_KEY, candidatePub);
    await kvTrx.setIfAbsent(VAPID_PRIVATE_KEY, candidatePrivEnc);
  });
  // Use whatever won the race; it decrypts under the shared master key.
  const [finalPub, finalPrivEnc] = await Promise.all([
    kv.get(VAPID_PUBLIC_KEY),
    kv.get(VAPID_PRIVATE_KEY),
  ]);
  if (finalPub == null || finalPrivEnc == null) {
    throw new Error('vapid keys missing after generation');
  }
  const privateKey = aesDecrypt(finalPrivEnc, keys.aesKey);
  cached = { publicKey: finalPub, privateKey };
  setVapidDetails(subject, finalPub, privateKey);
  return cached;
}
