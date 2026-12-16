import { afterEach, describe, expect, it } from 'vitest';
import type { ChannelKind } from '@prime/contracts';
import { aesEncrypt } from '../../src/crypto/aesgcm.ts';
import { repos } from '../../src/repos/index.ts';
import type { ChannelDomain } from '../../src/repos/reminders.ts';
import type { OutboundMessage } from '../../src/services/notify/deliver.ts';
import { ntfyTransport } from '../../src/services/notify/ntfy.ts';
import { gotifyTransport } from '../../src/services/notify/gotify.ts';
import { webpushTransport, type PushSender } from '../../src/services/notify/webpush.ts';
import { createTestApp, type TestApp } from '../app.ts';
import { createUser } from './helpers.ts';

let t: TestApp;

afterEach(async () => {
  await t?.close();
});

const message: OutboundMessage = {
  nid: 'nid-1',
  title: 'Task',
  body: 'Starts in 10m',
  url: 'http://localhost:8080/calendar?item=task:abc',
  completeUrl: 'http://localhost:8080/calendar?item=task:abc&complete=1',
  snoozeToken: 'tok-snooze',
  startTimerToken: 'tok-timer',
};

async function channelRow(kind: ChannelKind, config: Record<string, unknown>): Promise<ChannelDomain> {
  const userId = await createUser(t, `${kind}@example.com`, { timezone: 'UTC' });
  return repos({ db: t.deps.db, userId }).notificationChannels.insert({
    kind,
    name: kind,
    config: aesEncrypt(JSON.stringify(config), t.deps.keys.aesKey),
  });
}

describe('ntfy transport payload shape', () => {
  it('posts JSON with click + 3 actions incl start timer, bearer auth', async () => {
    t = await createTestApp();
    const channel = await channelRow('ntfy', { server: 'https://ntfy.example/', topic: 'alerts', token: 'sekret' });
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;
    const fetchFn: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedInit = init;
      return new Response(null, { status: 200 });
    };
    const result = await ntfyTransport({ keys: t.deps.keys, publicUrl: 'http://localhost:8080', fetchFn }).send(channel, message);

    expect(result).toEqual({ ok: true });
    expect(capturedUrl).toBe('https://ntfy.example/alerts');
    expect(capturedInit?.headers).toMatchObject({ Authorization: 'Bearer sekret' });
    const body = JSON.parse(String(capturedInit?.body)) as {
      topic: string;
      title: string;
      message: string;
      click: string;
      actions: { action: string; label: string; url?: string; method?: string }[];
    };
    expect(body.topic).toBe('alerts');
    expect(body.title).toBe('Task');
    expect(body.message).toBe('Starts in 10m');
    expect(body.click).toBe(message.url);
    expect(body.actions).toHaveLength(3);
    expect(body.actions[0]).toEqual({ action: 'view', label: 'Mark done', url: message.completeUrl });
    expect(body.actions[1]).toEqual({
      action: 'http',
      label: 'Snooze 10m',
      url: 'http://localhost:8080/api/v1/notify/action?t=tok-snooze',
      method: 'POST',
    });
    expect(body.actions[2]).toEqual({
      action: 'http',
      label: 'Start timer',
      url: 'http://localhost:8080/api/v1/notify/action?t=tok-timer',
      method: 'POST',
    });
  });

  it('omits start timer for events and reports non-ok statuses', async () => {
    t = await createTestApp();
    const channel = await channelRow('ntfy', { server: 'https://ntfy.example', topic: 't' });
    let capturedBody = '';
    const fetchFn: typeof fetch = async (input, init) => {
      capturedBody = String(init?.body);
      return new Response(null, { status: 401 });
    };
    const result = await ntfyTransport({ keys: t.deps.keys, publicUrl: 'http://localhost:8080', fetchFn }).send(channel, {
      ...message,
      startTimerToken: null,
    });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('401');
    const actions = (JSON.parse(capturedBody) as { actions: unknown[] }).actions;
    expect(actions).toHaveLength(2);
  });
});

describe('gotify transport payload shape', () => {
  it('posts message with priority 5 and click extra', async () => {
    t = await createTestApp();
    const channel = await channelRow('gotify', { url: 'https://gotify.example/', token: 'abc' });
    let capturedUrl = '';
    let capturedBody = '';
    const fetchFn: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedBody = String(init?.body);
      return new Response(null, { status: 200 });
    };
    const result = await gotifyTransport({ keys: t.deps.keys, publicUrl: 'http://localhost:8080', fetchFn }).send(channel, message);
    expect(result).toEqual({ ok: true });
    expect(capturedUrl).toBe('https://gotify.example/message?token=abc');
    expect(JSON.parse(capturedBody)).toEqual({
      title: 'Task',
      message: 'Starts in 10m',
      priority: 5,
      extras: { 'client::notification': { click: { url: message.url } } },
    });
  });

  it('fails fast without a token', async () => {
    t = await createTestApp();
    const channel = await channelRow('gotify', { url: 'https://gotify.example' });
    const result = await gotifyTransport({ keys: t.deps.keys, publicUrl: 'http://localhost:8080' }).send(channel, message);
    expect(result.ok).toBe(false);
  });
});

describe('web push transport payload shape', () => {
  it('sends exactly 2 actions + tokens.snooze_10m with TTL 1h', async () => {
    t = await createTestApp();
    const subscription = { endpoint: 'https://push.example.com/1', keys: { p256dh: 'k', auth: 'a' } };
    const channel = await channelRow('webpush', { deviceName: 'Firefox', subscription });
    const calls: { subscription: unknown; payload: string; options: unknown }[] = [];
    const sender: PushSender = {
      sendNotification: async (sub, payload, options) => {
        calls.push({ subscription: sub, payload, options });
      },
    };
    const result = await webpushTransport({ db: t.deps.db, keys: t.deps.keys, sender }).send(channel, message);
    expect(result).toEqual({ ok: true });
    expect(calls.length).toBe(1);
    const call = calls[0] as NonNullable<(typeof calls)[0]>;
    expect(call.options).toEqual({ TTL: 3600 });
    const payload = JSON.parse(call.payload) as {
      nid: string;
      title: string;
      body: string;
      url: string;
      actions: { action: string; title: string }[];
      tokens: { snooze_10m: string };
    };
    expect(payload).toEqual({
      nid: message.nid,
      title: 'Task',
      body: 'Starts in 10m',
      url: message.url,
      actions: [
        { action: 'done', title: 'Mark done' },
        { action: 'snooze', title: 'Snooze 10m' },
      ],
      tokens: { snooze_10m: message.snoozeToken },
    });
  });

  it('maps 404/410 to gone:true', async () => {
    t = await createTestApp();
    const subscription = { endpoint: 'https://push.example.com/2', keys: { p256dh: 'k', auth: 'a' } };
    const channel = await channelRow('webpush', { deviceName: 'X', subscription });
    const sender: PushSender = {
      sendNotification: async () => {
        const err = new Error('not found') as Error & { statusCode: number };
        err.statusCode = 404;
        throw err;
      },
    };
    const result = await webpushTransport({ db: t.deps.db, keys: t.deps.keys, sender }).send(channel, message);
    expect(result).toMatchObject({ ok: false, gone: true });
  });
});
