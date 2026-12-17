import { afterEach, describe, expect, it } from 'vitest';
import { aesEncrypt } from '../../src/crypto/aesgcm.ts';
import { repos } from '../../src/repos/index.ts';
import { createTestApp, type TestApp } from '../app.ts';
import { api } from '../items/helpers.ts';
import { createUser, login } from './helpers.ts';
import {
  CONFIG_UNREADABLE_MSG,
  deliverMessage,
  makeTransports,
  type OutboundMessage,
} from '../../src/services/notify/deliver.ts';
import { makeServiceCtx } from '../../src/services/context.ts';
import type { ChannelDomain } from '../../src/repos/reminders.ts';
import type { LookupFn } from '../../src/services/notify/ssrf.ts';

let t: TestApp;
let cookie: string;
let userId: string;

afterEach(async () => {
  await t?.close();
});

/** Fake resolver: hostname -> addresses; unknown hosts reject. */
function lookupFnFor(map: Record<string, string[]>): LookupFn {
  return async (hostname: string) => {
    const addrs = map[hostname];
    if (!addrs) throw new Error('ENOTFOUND ' + hostname);
    return addrs.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
  };
}

const PUBLIC_DNS = lookupFnFor({ 'g.example': ['93.184.216.34'] });

async function fresh(): Promise<void> {
  t = await createTestApp();
  userId = await createUser(t, 'chan@example.com', { timezone: 'UTC' });
  cookie = await login(t, 'chan@example.com');
}

/** A channel whose config was encrypted under a different (old) secret key. */
async function undecryptableChannel(kind: ChannelDomain['kind']): Promise<ChannelDomain> {
  const wrongKey = Buffer.alloc(32, 7);
  const config =
    kind === 'webpush'
      ? {
          deviceName: 'Old',
          subscription: {
            endpoint: 'https://push.example.com/x',
            keys: { p256dh: 'a', auth: 'b' },
          },
        }
      : kind === 'ntfy'
        ? { server: 'https://ntfy.example', topic: 't', token: 'tok' }
        : { url: 'https://gotify.example', token: 'tok' };
  return repos({ db: t.deps.db, userId }).notificationChannels.insert({
    kind,
    name: 'legacy',
    config: aesEncrypt(JSON.stringify(config), wrongKey),
  });
}

const message: OutboundMessage = {
  nid: 'nid-x',
  title: 'T',
  body: 'B',
  url: 'http://localhost:8080/calendar',
  completeUrl: 'http://localhost:8080/calendar?complete=1',
  snoozeToken: 'tok',
  startTimerToken: null,
};

describe('channel list resilience after a key change', () => {
  it('GET /channels returns an undecryptable channel with configError instead of 500', async () => {
    await fresh();
    await undecryptableChannel('gotify');
    const res = await api(t.app, cookie, 'GET', '/api/v1/channels');
    expect(res.status).toBe(200);
    const rows = res.body as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.configError).toBe(true);
    expect(rows[0]?.config).toEqual({ url: '', hasToken: false });
    // Decryptable channels are unaffected.
    await repos({ db: t.deps.db, userId }).notificationChannels.insert({
      kind: 'ntfy',
      name: 'good',
      config: aesEncrypt(
        JSON.stringify({ server: 'https://n.example', topic: 'x' }),
        t.deps.keys.aesKey,
      ),
    });
    const res2 = await api(t.app, cookie, 'GET', '/api/v1/channels');
    const good = (res2.body as Array<Record<string, unknown>>).find((r) => r.name === 'good');
    expect(good).toBeTruthy();
    expect(good?.configError).toBeUndefined();
    expect(good?.config).toEqual({ server: 'https://n.example', topic: 'x', hasToken: false });
  });
});

describe('delivery skips undecryptable channels', () => {
  it('records the clear last_error and never throws', async () => {
    await fresh();
    const channel = await undecryptableChannel('ntfy');
    const ctx = makeServiceCtx(t.deps, userId);
    const transports = makeTransports({
      db: t.deps.db,
      keys: t.deps.keys,
      publicUrl: 'http://localhost:8080',
    });
    await expect(deliverMessage(ctx, transports, [channel], message)).resolves.toBeUndefined();
    const updated = await ctx.repos.notificationChannels.find(channel.id);
    expect(updated?.lastError).toBe(CONFIG_UNREADABLE_MSG);
    expect(updated?.lastError).not.toContain('tok');
  });

  it('leaves decrypted channels untouched by the decrypt guard', async () => {
    await fresh();
    const channel = await repos({ db: t.deps.db, userId }).notificationChannels.insert({
      kind: 'gotify',
      name: 'ok',
      config: aesEncrypt(
        JSON.stringify({ url: 'https://g.example', token: 'tok' }),
        t.deps.keys.aesKey,
      ),
    });
    const ctx = makeServiceCtx(t.deps, userId);
    const fetchFn: typeof fetch = async () => new Response(null, { status: 200 });
    const transports = makeTransports({
      db: t.deps.db,
      keys: t.deps.keys,
      publicUrl: 'http://localhost:8080',
      fetchFn,
      lookupFn: PUBLIC_DNS,
    });
    await deliverMessage(ctx, transports, [channel], message);
    expect((await ctx.repos.notificationChannels.find(channel.id))?.lastError).toBeNull();
  });
});

describe('channel endpoint guards', () => {
  it('rejects webpush endpoints that are not https or resolve privately', async () => {
    await fresh();
    const payload = (endpoint: string) => ({
      deviceName: 'Phone',
      subscription: { endpoint, keys: { p256dh: 'k', auth: 'a' } },
    });
    const badScheme = await api(
      t.app,
      cookie,
      'POST',
      '/api/v1/channels/webpush',
      payload('http://push.example.com/1'),
    );
    expect(badScheme.status).toBe(422);
    const loopback = await api(
      t.app,
      cookie,
      'POST',
      '/api/v1/channels/webpush',
      payload('https://127.0.0.1/1'),
    );
    expect(loopback.status).toBe(422);
    const badHost = await api(
      t.app,
      cookie,
      'POST',
      '/api/v1/channels/webpush',
      payload('https://nope.invalid/1'),
    );
    expect(badHost.status).toBe(422);
    // A public-style endpoint still goes through the real DNS resolver; if it
    // resolves it's stored, otherwise 422 — so no row must exist either way here.
    const rows = (await api(t.app, cookie, 'GET', '/api/v1/channels')).body as unknown[];
    expect(rows).toHaveLength(0);
  });

  it('rate-limits the channel test endpoint to 10/min per user', async () => {
    await fresh();
    // A loopback endpoint is always blocked instantly, so the throttle is the
    // only thing standing between request 11 and 429.
    const channel = await repos({ db: t.deps.db, userId }).notificationChannels.insert({
      kind: 'webpush',
      name: 'push',
      config: aesEncrypt(
        JSON.stringify({
          deviceName: 'x',
          subscription: { endpoint: 'https://127.0.0.1/1', keys: { p256dh: 'k', auth: 'a' } },
        }),
        t.deps.keys.aesKey,
      ),
    });
    for (let i = 0; i < 10; i++) {
      const res = await api(t.app, cookie, 'POST', `/api/v1/channels/${channel.id}/test`, {});
      expect(res.status, `attempt ${i + 1}`).toBe(200);
    }
    const blocked = await api(t.app, cookie, 'POST', `/api/v1/channels/${channel.id}/test`, {});
    expect(blocked.status).toBe(429);
    const blockedBody = blocked.body as {
      error?: { code?: string; details?: { retryAfter?: number } };
    };
    expect(blockedBody.error?.code).toBe('rate_limited');
    expect(blockedBody.error?.details?.retryAfter).toBeGreaterThan(0);
  });
});
