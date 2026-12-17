import { lookup as dnsLookup } from 'node:dns/promises';

/**
 * Guarded fetch for user-controlled notify URLs (ntfy/gotify/webpush).
 * Resolves DNS first and refuses loopback/link-local/private/ULA/metadata
 * ranges (IPv4 + IPv6 incl. IPv4-mapped) unless `allowPrivate` is set; never
 * follows redirects and aborts after `timeoutMs`.
 */

export interface SafeFetchOptions {
  /** Allow private/loopback targets (LAN ntfy/gotify). Default false. */
  allowPrivate?: boolean;
  /** Timeout in ms (default 10_000). */
  timeoutMs?: number;
  /** Test seams. */
  lookupFn?: LookupFn;
  fetchFn?: FetchFn;
}

export type LookupFn = (
  hostname: string,
  options: { all: true },
) => Promise<Array<{ address: string; family: number }>>;

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export class SafeFetchError extends Error {
  readonly reason: 'blocked' | 'redirect' | 'unsupported';
  constructor(reason: SafeFetchError['reason'], message: string) {
    super(message);
    this.name = 'SafeFetchError';
    this.reason = reason;
  }
}

/** IPv4 /8../4 subnets that must never be reachable from the server. */
const IPV4_BLOCKED: Array<[number, number]> = [
  [0x00000000, 8], // 0.0.0.0/8 (this host)
  [0x0a000000, 8], // 10.0.0.0/8 private
  [0x64400000, 10], // 100.64.0.0/10 CGNAT
  [0x7f000000, 8], // 127.0.0.0/8 loopback
  [0xa9fe0000, 16], // 169.254.0.0/16 link-local (incl. cloud metadata)
  [0xac100000, 12], // 172.16.0.0/12 private
  [0xc0a80000, 16], // 192.168.0.0/16 private
  [0xe0000000, 4], // 224.0.0.0/4 multicast
  [0xf0000000, 4], // 240.0.0.0/4 reserved / broadcast
];

function parseIpv4(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n >>> 0;
}

function isBlockedIpv4(n: number): boolean {
  for (const [base, prefix] of IPV4_BLOCKED) {
    const shift = 32 - prefix;
    if (n >>> shift === base >>> shift) return true;
  }
  return false;
}

/** Expanded 16-bit groups (8) of an IPv6 address, IPv4 tail folded into 2 groups. */
function ipv6Groups(ip: string): number[] | null {
  const raw = (ip.split('%')[0] ?? '').trim(); // strip zone id
  let head = raw;
  let tail: number[] = [];
  const lastColon = raw.lastIndexOf(':');
  const maybeV4 = raw.slice(lastColon + 1);
  if (maybeV4.includes('.')) {
    const v4 = parseIpv4(maybeV4);
    if (v4 == null) return null;
    head = raw.slice(0, lastColon);
    tail = [(v4 >>> 16) & 0xffff, v4 & 0xffff];
  }
  const parts = head.split('::');
  if (parts.length > 2) return null;
  const left = (parts[0] ?? '').length > 0 ? (parts[0] as string).split(':') : [];
  const right = (parts[1] ?? '').length > 0 ? (parts[1] as string).split(':') : [];
  const group = (p: string): number | null =>
    /^[0-9a-fA-F]{1,4}$/.test(p) ? parseInt(p, 16) : null;
  const groups: number[] = [];
  for (const p of left) {
    const g = group(p);
    if (g == null) return null;
    groups.push(g);
  }
  if (parts.length === 2) {
    const pad = 8 - left.length - right.length - tail.length;
    if (pad < 0) return null;
    for (let i = 0; i < pad; i++) groups.push(0);
  }
  for (const p of right) {
    const g = group(p);
    if (g == null) return null;
    groups.push(g);
  }
  groups.push(...tail);
  return groups.length === 8 ? groups : null;
}

function isBlockedIpv6(g: number[]): boolean {
  const all = (from: number, to: number, val: number): boolean => {
    for (let i = from; i <= to; i++) if ((g[i] ?? 0) !== val) return false;
    return true;
  };
  if (all(0, 7, 0)) return true; // ::
  if (all(0, 6, 0) && (g[7] ?? 0) === 1) return true; // ::1 loopback
  // IPv4-mapped ::ffff:0:0/96 — apply the IPv4 rules to the embedded address.
  if (all(0, 4, 0) && (g[5] ?? 0) === 0xffff) {
    const v4 = ((g[6] ?? 0) << 16) | (g[7] ?? 0);
    return isBlockedIpv4(v4 >>> 0);
  }
  if (((g[0] ?? 0) & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
  if (((g[0] ?? 0) & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if (((g[0] ?? 0) & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  return false;
}

/** True when `ip` (v4 or v6 string, incl. IPv4-mapped) is a blocked range. */
export function isBlockedAddress(ip: string): boolean {
  if (ip.includes(':')) {
    const g = ipv6Groups(ip);
    return g != null && isBlockedIpv6(g);
  }
  const v4 = parseIpv4(ip);
  return v4 != null && isBlockedIpv4(v4);
}

async function lookupAll(hostname: string, lookupFn: LookupFn): Promise<string[]> {
  const records = await lookupFn(hostname, { all: true });
  return records.map((r) => r.address);
}

export type TargetCheck =
  | { ok: true }
  | { ok: false; reason: 'invalid_url'; url: string }
  | { ok: false; reason: 'blocked'; host: string; address?: string };

/**
 * Scheme + resolved-address check for a notify target URL without fetching.
 * Shared by the fetch guard and the web-push endpoint validation.
 */
export async function checkTargetUrl(
  url: string,
  opts: { allowPrivate?: boolean; lookupFn?: LookupFn } = {},
): Promise<TargetCheck> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, reason: 'invalid_url', url };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'invalid_url', url };
  }
  if (opts.allowPrivate === true) return { ok: true };
  const lookupFn = opts.lookupFn ?? dnsLookup;
  let addresses: string[];
  try {
    addresses = await lookupAll(parsed.hostname, lookupFn);
  } catch {
    return { ok: false, reason: 'blocked', host: parsed.hostname };
  }
  for (const addr of addresses) {
    if (isBlockedAddress(addr)) {
      return { ok: false, reason: 'blocked', host: parsed.hostname, address: addr };
    }
  }
  return { ok: true };
}

/**
 * Fetch `url` after validating scheme + resolved address, with a timeout and no
 * redirect following. `allowPrivate` (e.g. from PRIME_NOTIFY_ALLOW_PRIVATE)
 * skips the address checks for LAN self-hosted notify servers.
 */
export async function safeFetch(
  url: string,
  init: RequestInit = {},
  opts: SafeFetchOptions = {},
): Promise<Response> {
  const allowPrivate = opts.allowPrivate === true;
  const lookupFn = opts.lookupFn ?? dnsLookup;
  const fetchFn = opts.fetchFn ?? globalThis.fetch;
  const timeoutMs = opts.timeoutMs ?? 10_000;

  const check = await checkTargetUrl(url, { allowPrivate, lookupFn });
  if (!check.ok) {
    if (check.reason === 'invalid_url') {
      throw new SafeFetchError('unsupported', `invalid url: ${url}`);
    }
    const detail = check.address
      ? `blocked address ${check.address} for ${check.host}`
      : `cannot resolve host: ${check.host}`;
    throw new SafeFetchError('blocked', detail);
  }

  const controller = new AbortController();
  if (init.signal != null) {
    if (init.signal.aborted) controller.abort();
    else init.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { ...init, redirect: 'manual', signal: controller.signal });
    if (res.status >= 300 && res.status < 400) {
      throw new SafeFetchError(
        'redirect',
        `redirects are not allowed (${res.status} ${res.statusText})`,
      );
    }
    return res;
  } finally {
    clearTimeout(timer);
  }
}