import { randomBytes } from 'node:crypto';

const TTL_MS = 60 * 60 * 1000;
/** Cap on pending files per user and on total buffered bytes. */
export const MAX_FILES_PER_USER = 10;
export const MAX_TOTAL_BYTES = 50 * 1024 * 1024;

interface Entry {
  userId: string;
  text: string;
  bytes: number;
  expiresAt: number;
}

const files = new Map<string, Entry>();
let totalBytes = 0;

function sweepExpired(): void {
  const now = Date.now();
  for (const [id, entry] of files) {
    if (now > entry.expiresAt) {
      files.delete(id);
      totalBytes -= entry.bytes;
    }
  }
}

/** Store an uploaded ICS body bound to the uploading user; null when capped. */
export function storeIcsFile(text: string, userId: string): string | null {
  sweepExpired();
  const bytes = Buffer.byteLength(text);
  if (bytes > MAX_TOTAL_BYTES) return null;
  let userCount = 0;
  const projected = totalBytes + bytes;
  for (const entry of files.values()) {
    if (entry.userId === userId) userCount++;
  }
  if (userCount >= MAX_FILES_PER_USER || projected > MAX_TOTAL_BYTES) return null;
  const id = randomBytes(9).toString('base64url');
  files.set(id, { userId, text, bytes, expiresAt: Date.now() + TTL_MS });
  totalBytes = projected;
  return id;
}

/** Take (and delete) a stored file for `userId`. null when missing/expired/other user. */
export function takeIcsFile(id: string, userId: string): string | null {
  const entry = files.get(id);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt || entry.userId !== userId) return null;
  files.delete(id);
  totalBytes -= entry.bytes;
  return entry.text;
}

/** Exposed for tests: current pending count for one user. */
export function pendingIcsCount(userId: string): number {
  let n = 0;
  for (const entry of files.values()) if (entry.userId === userId) n++;
  return n;
}
