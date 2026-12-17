import type { Hono } from 'hono';
import {
  createChannel as createChannelEp,
  createWebPushChannel as createWebPushChannelEp,
  deleteChannel as deleteChannelEp,
  listChannels as listChannelsEp,
  patchChannel as patchChannelEp,
  testChannel as testChannelEp,
  ApiError,
  newId,
  type ChannelDTO,
  type PushSubscription,
} from '@prime/contracts';
import { aesDecrypt, aesEncrypt } from '../../crypto/aesgcm.ts';
import type { DerivedKeys } from '../../crypto/secret.ts';
import { issueActionToken, reserveChannelTest } from '../../services/notify/actions.ts';
import { makeTransports, type OutboundMessage } from '../../services/notify/deliver.ts';
import { checkPushEndpoint } from '../../services/notify/webpush.ts';
import type { ChannelDomain, ChannelPatch } from '../../repos/reminders.ts';
import type { Deps } from '../../services/context.ts';
import { registerEndpoint } from '../registerEndpoint.ts';

function decryptChannel(channel: ChannelDomain, keys: DerivedKeys): Record<string, unknown> {
  return JSON.parse(aesDecrypt(channel.config, keys.aesKey)) as Record<string, unknown>;
}

const hasToken = (value: unknown): boolean => typeof value === 'string' && value !== '';

/** DTO view — secrets replaced by `hasToken`; unreadable configs flagged. */
function redactChannel(channel: ChannelDomain, keys: DerivedKeys): ChannelDTO {
  const base = channelBase(channel);
  let cfg: Record<string, unknown>;
  try {
    cfg = decryptChannel(channel, keys);
  } catch {
    return { ...base, config: configForKind(channel.kind), configError: true };
  }
  switch (channel.kind) {
    case 'webpush':
      return {
        ...base,
        config: { deviceName: typeof cfg.deviceName === 'string' ? cfg.deviceName : '' },
      };
    case 'ntfy':
      return {
        ...base,
        config: {
          server: String(cfg.server ?? ''),
          topic: String(cfg.topic ?? ''),
          hasToken: hasToken(cfg.token),
        },
      };
    case 'gotify':
      return { ...base, config: { url: String(cfg.url ?? ''), hasToken: hasToken(cfg.token) } };
  }
}

function channelBase(channel: ChannelDomain) {
  return {
    id: channel.id,
    kind: channel.kind,
    name: channel.name,
    enabled: channel.enabled,
    lastTestAt: channel.lastTestAt,
    lastError: channel.lastError,
    createdAt: channel.createdAt,
    updatedAt: channel.updatedAt,
    version: channel.version,
  };
}

function configForKind(kind: ChannelDomain['kind']): ChannelDTO['config'] {
  switch (kind) {
    case 'webpush':
      return { deviceName: '' };
    case 'ntfy':
      return { server: '', topic: '', hasToken: false };
    case 'gotify':
      return { url: '', hasToken: false };
  }
}

/** Partial config patch merged into the existing (decrypted) config; token '' clears it. Returns null when nothing changed. */
function mergeChannelConfig(
  channel: ChannelDomain,
  patch: { server?: string; topic?: string; token?: string } | { url?: string; token?: string },
  keys: DerivedKeys,
): Record<string, unknown> | null {
  const existing = decryptChannel(channel, keys);
  if (channel.kind === 'webpush') {
    throw new ApiError('validation', 'WebPush config is managed via POST /channels/webpush');
  }
  if (channel.kind === 'ntfy') {
    const p = patch as { server?: string; topic?: string; token?: string };
    if ('url' in p) throw new ApiError('validation', 'Config shape does not match channel kind');
    if (!('server' in p) && !('topic' in p) && !('token' in p)) return null;
    return {
      server: p.server ?? existing.server ?? '',
      topic: p.topic ?? existing.topic ?? '',
      ...tokenPatch(p.token, existing.token),
    };
  }
  const p = patch as { url?: string; token?: string };
  if ('server' in p || 'topic' in p)
    throw new ApiError('validation', 'Config shape does not match channel kind');
  if (!('url' in p) && !('token' in p)) return null;
  return { url: p.url ?? existing.url ?? '', ...tokenPatch(p.token, existing.token) };
}

function tokenPatch(next: string | undefined, prev: unknown): { token?: string } {
  if (next === undefined) return prev == null ? {} : { token: String(prev) };
  if (next === '') return {};
  return { token: next };
}

/** LWW — a stale baseVersion surfaces `X-Prime-Conflict: overwritten`. */
function lww(
  baseVersion: number | undefined,
  row: { version: number },
  dto: ChannelDTO,
): ChannelDTO & { conflict?: true } {
  if (baseVersion !== undefined && baseVersion < row.version)
    return { ...dto, conflict: true as const };
  return dto;
}

export function registerChannels(api: Hono, deps: Deps): void {
  registerEndpoint(
    api,
    deps,
    createChannelEp,
    async (ctx, _c, input) => {
      const row = await ctx.repos.notificationChannels.insert({
        kind: input.body.kind,
        name: input.body.name,
        config: aesEncrypt(JSON.stringify(input.body.config), deps.keys.aesKey),
      });
      return redactChannel(row, deps.keys);
    },
    { invalidate: ['channels'] },
  );

  registerEndpoint(api, deps, listChannelsEp, async (ctx) => {
    const rows = await ctx.repos.notificationChannels.list();
    return rows.map((row) => redactChannel(row, deps.keys));
  });

  registerEndpoint(
    api,
    deps,
    patchChannelEp,
    async (ctx, _c, input) => {
      const channel = await ctx.repos.notificationChannels.find(input.params.id);
      if (!channel) throw new ApiError('not_found', 'Channel not found');
      const patch: ChannelPatch = {};
      if (input.body.name !== undefined) patch.name = input.body.name;
      if (input.body.enabled !== undefined) patch.enabled = input.body.enabled;
      if (input.body.config !== undefined) {
        const merged = mergeChannelConfig(channel, input.body.config, deps.keys);
        if (merged != null) patch.config = aesEncrypt(JSON.stringify(merged), deps.keys.aesKey);
      }
      const updated = await ctx.repos.notificationChannels.update(channel.id, patch);
      if (!updated) throw new ApiError('not_found', 'Channel not found');
      return lww(input.body.baseVersion, updated, redactChannel(updated, deps.keys));
    },
    { invalidate: ['channels'] },
  );

  registerEndpoint(
    api,
    deps,
    deleteChannelEp,
    async (ctx, _c, input) => {
      const channel = await ctx.repos.notificationChannels.find(input.params.id);
      if (!channel) throw new ApiError('not_found', 'Channel not found');
      await ctx.repos.notificationChannels.softDelete(channel.id);
      return { ok: true as const };
    },
    { invalidate: ['channels'] },
  );

  registerEndpoint(
    api,
    deps,
    testChannelEp,
    async (ctx, _c, input) => {
      const throttle = await reserveChannelTest(deps, ctx.userId);
      if (!throttle.allowed) {
        throw new ApiError('rate_limited', 'Too many test requests', {
          retryAfter: throttle.retryAfterSec,
        });
      }
      const channel = await ctx.repos.notificationChannels.find(input.params.id);
      if (!channel) throw new ApiError('not_found', 'Channel not found');
      const transports = makeTransports({
        db: deps.db,
        keys: deps.keys,
        publicUrl: deps.config.publicUrl,
        vapidSubject: deps.config.vapidSubject,
        notifyAllowPrivate: deps.config.notifyAllowPrivate,
      });
      const now = ctx.clock.now();
      const nid = newId();
      const message: OutboundMessage = {
        nid,
        title: 'Prime test',
        body: 'This is a test notification',
        url: `${deps.config.publicUrl}/calendar`,
        completeUrl: `${deps.config.publicUrl}/calendar?complete=1`,
        snoozeToken: issueActionToken(deps.keys, ctx.userId, nid, 'snooze_10m', now),
        startTimerToken: null,
      };
      const result = await transports[channel.kind].send(channel, message);
      await ctx.repos.notificationChannels.update(channel.id, {
        lastTestAt: now,
        lastError: result.ok ? null : (result.error ?? 'test failed'),
      });
      if (result.gone) await ctx.repos.notificationChannels.softDelete(channel.id);
      return { ok: result.ok, ...(result.ok ? {} : { error: result.error ?? 'test failed' }) };
    },
    { invalidate: ['channels'] },
  );

  registerEndpoint(
    api,
    deps,
    createWebPushChannelEp,
    async (ctx, _c, input) => {
      const { subscription, deviceName } = input.body;
      // Only https endpoints that resolve to public hosts may be stored; the
      // same guard runs again before every send.
      const endpointCheck = await checkPushEndpoint(subscription.endpoint, {
        allowPrivate: deps.config.notifyAllowPrivate,
      });
      if (endpointCheck === 'invalid_url') {
        throw new ApiError('validation', 'Push endpoint must be an https URL');
      }
      if (endpointCheck === 'blocked') {
        throw new ApiError('validation', 'Push endpoint must not be a private address');
      }
      // Re-registering the same endpoint updates the channel instead of duplicating it.
      const channels = await ctx.repos.notificationChannels.list();
      for (const channel of channels) {
        if (channel.kind !== 'webpush') continue;
        let cfg: { subscription?: PushSubscription };
        try {
          cfg = decryptChannel(channel, deps.keys) as { subscription?: PushSubscription };
        } catch {
          continue;
        }
        if (cfg.subscription?.endpoint === subscription.endpoint) {
          const updated = await ctx.repos.notificationChannels.update(channel.id, {
            config: aesEncrypt(JSON.stringify({ deviceName, subscription }), deps.keys.aesKey),
          });
          if (!updated) throw new ApiError('not_found', 'Channel not found');
          return lww(input.body.baseVersion, updated, redactChannel(updated, deps.keys));
        }
      }
      const row = await ctx.repos.notificationChannels.insert({
        kind: 'webpush',
        name: deviceName,
        config: aesEncrypt(JSON.stringify({ deviceName, subscription }), deps.keys.aesKey),
      });
      return redactChannel(row, deps.keys);
    },
    { invalidate: ['channels'] },
  );
}
