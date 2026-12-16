import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const IV_LEN = 12;
const TAG_LEN = 16;

/**
 * AES-256-GCM encrypt. Output = `iv || authTag || ciphertext` base64url.
 * Key must be 32 bytes. Used for notification-channel configs and VAPID private key.
 */
export function aesEncrypt(plaintext: string, key: Buffer): string {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

/** Inverse of {@link aesEncrypt}. Throws on tamper (auth tag mismatch). */
export function aesDecrypt(payload: string, key: Buffer): string {
  const raw = Buffer.from(payload, 'base64url');
  if (raw.length < IV_LEN + TAG_LEN) throw new Error('ciphertext too short');
  const iv = raw.subarray(0, IV_LEN);
  const tag = raw.subarray(IV_LEN, IV_LEN + TAG_LEN);
  const data = raw.subarray(IV_LEN + TAG_LEN);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}