// Post-auth cache seeding: the session lands in the query cache so router
// guards see it on the next navigation, and the instance cache never keeps
// saying setupDone=false after a successful setup/login.
import { beforeEach, describe, expect, it } from 'vitest';
import { VERSION, type MeResponse } from '@prime/contracts';
import { queryClient } from '../../app/queryClient.ts';
import { clearSession, storeSession } from './session.ts';

const INSTANCE = () => ({
  name: 'Prime @ home',
  registrationMode: 'invite' as const,
  setupDone: false,
  version: VERSION,
  sourceUrl: 'https://example.com',
  vapidPublicKey: null,
});

const ME = {
  user: {
    id: 'u-1',
    email: 'maya@example.com',
    name: 'Maya',
    role: 'user',
    status: 'active',
    avatarColor: 'indigo',
    createdAt: 0,
    lastActiveAt: null,
  },
  settings: { theme: 'system' },
} as unknown as MeResponse;

beforeEach(() => {
  queryClient.clear();
});

describe('storeSession', () => {
  it('seeds the me + settings caches', () => {
    storeSession(ME);
    expect(queryClient.getQueryData(['me'])).toBe(ME);
    expect(queryClient.getQueryData(['settings'])).toEqual(ME.settings);
  });

  it('flips a cached setupDone=false instance to true synchronously', () => {
    // The router guard may hold a stale instance (setupDone=false) with a long
    // staleTime; storeSession must fix it before the next navigation resolves.
    queryClient.setQueryData(['instance'], INSTANCE());
    storeSession(ME);
    expect(queryClient.getQueryData<{ setupDone: boolean }>(['instance'])?.setupDone).toBe(true);
  });
});

describe('clearSession', () => {
  it('clears me + settings and keeps the instance query', () => {
    queryClient.setQueryData(['settings'], ME.settings);
    clearSession();
    expect(queryClient.getQueryData(['me'])).toBeNull();
    expect(queryClient.getQueryData(['settings'])).toBeUndefined();
  });
});