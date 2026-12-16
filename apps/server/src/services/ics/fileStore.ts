import { randomBytes } from 'node:crypto';

const TTL_MS = 60 * 60 * 1000;
const files = new Map<string, { text: string; expiresAt: number }>();

/** Store an uploaded ICS body; the returned id is single-use within 1h. */
export function storeIcsFile(text: string): string {
  const id = randomBytes(9).toString('base64url');
  files.set(id, { text, expiresAt: Date.now() + TTL_MS });
  return id;
}

/** Take (and delete) a stored file. null when missing or expired. */
export function takeIcsFile(id: string): string | null {
  const entry = files.get(id);
  if (!entry) return null;
  files.delete(id);
  if (Date.now() > entry.expiresAt) return null;
  return entry.text;
}
