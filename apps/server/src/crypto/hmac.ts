import { createHmac, timingSafeEqual } from 'node:crypto';

/** Compact signed action token payload (used by `/notify/action`). */
export interface ActionPayload {
  uid: string;
  nid: string;
  action: string;
  /** expiry as epoch ms */
  exp: number;
  /** random single-use nonce */
  nonce: string;
}

const SEP = '\u0001';

function encode(p: ActionPayload): string {
  return `${p.uid}${SEP}${p.nid}${SEP}${p.action}${SEP}${p.exp}${SEP}${p.nonce}`;
}

function decode(body: string): ActionPayload {
  const [uid, nid, action, exp, nonce] = body.split(SEP);
  if (!uid || !nid || !action || !exp || !nonce) throw new Error('malformed action token body');
  return { uid, nid, action, exp: Number(exp), nonce };
}

/**
 * `base64url(body).sig` where body = uid<sep>nid<sep>action<sep>exp<sep>nonce
 * and sig = HMAC-SHA256(body). Stateless; the nonce makes each token unique.
 */
export function signActionToken(payload: ActionPayload, key: Buffer): string {
  const body = encode(payload);
  const sig = createHmac('sha256', key).update(body, 'utf8').digest();
  return `${Buffer.from(body, 'utf8').toString('base64url')}.${sig.toString('base64url')}`;
}

export function verifyActionToken(token: string, key: Buffer, now: number): ActionPayload | null {
  const dot = token.indexOf('.');
  if (dot < 0) return null;
  const bodyB64 = token.slice(0, dot);
  const sig = Buffer.from(token.slice(dot + 1), 'base64url');
  const body = Buffer.from(bodyB64, 'base64url').toString('utf8');
  const expected = createHmac('sha256', key).update(body, 'utf8').digest();
  if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return null;
  try {
    const payload = decode(body);
    if (payload.exp <= now) return null;
    return payload;
  } catch {
    return null;
  }
}
