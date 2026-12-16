import type { Kysely } from 'kysely';
import { generateVAPIDKeys, setVapidDetails } from 'web-push';
import type { Database } from '../../db/schema.ts';
import { aesDecrypt, aesEncrypt } from '../../crypto/aesgcm.ts';
import type { DerivedKeys } from '../../crypto/secret.ts';
import { systemRepos } from '../../repos/index.ts';

const VAPID_PUBLIC_KEY = 'vapid_public';
const VAPID_PRIVATE_KEY = 'vapid_private';
const VAPID_SUBJECT = 'mailto:prime@localhost';

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

let cached: VapidKeys | null = null;

/**
 * VAPID keys live in instance_kv: the public key plain, the private key
 * AES-GCM-encrypted. Generated once (web-push), cached in-process, and
 * registered on the web-push lib for sending. `GET /instance` reads
 * `vapid_public`; wireReminders() pre-warms this at boot when handed `deps`.
 */
export async function ensureVapidKeys(db: Kysely<Database>, keys: DerivedKeys): Promise<VapidKeys> {
  if (cached) return cached;
  const kv = systemRepos(db).instanceKv;
  const [pub, privEnc] = await Promise.all([kv.get(VAPID_PUBLIC_KEY), kv.get(VAPID_PRIVATE_KEY)]);
  if (pub != null && privEnc != null) {
    cached = { publicKey: pub, privateKey: aesDecrypt(privEnc, keys.aesKey) };
  } else {
    const generated = generateVAPIDKeys();
    cached = { publicKey: generated.publicKey, privateKey: generated.privateKey };
    await kv.set(VAPID_PUBLIC_KEY, generated.publicKey);
    await kv.set(VAPID_PRIVATE_KEY, aesEncrypt(generated.privateKey, keys.aesKey));
  }
  setVapidDetails(VAPID_SUBJECT, cached.publicKey, cached.privateKey);
  return cached;
}
