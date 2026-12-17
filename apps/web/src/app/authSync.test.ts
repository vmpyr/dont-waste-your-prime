import 'fake-indexeddb/auto';
import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAuthSync } from './authSync.ts';
import { getDB, OUTBOX_STORE, QUERY_CACHE_STORE, resetDBForTests } from '../api/db.ts';
import { dropOutbox, setOutboxUser, type OutboxItem } from '../api/outbox.ts';
import { removePersistedCache, setupPersistence } from '../api/persist.ts';

// Fake-indexeddb tests for the providers' auth resync: session loss wipes the
// persisted cache + that user's outbox (with a toast for discarded changes),
// a direct user switch drops the previous user's parked writes and tears the
// old persister subscription down, and repeated null events only clear once.

const item = (mutationId: string, userId: string): OutboxItem => ({
  userId,
  mutationId,
  path: '/tasks',
  method: 'POST',
  body: { title: 'x' },
  createdAt: Date.now(),
  attempts: 0,
});

function queryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, gcTime: 1000 * 60 * 60, retry: 0 },
    },
  });
}

async function flush(): Promise<void> {
  await new Promise((r) => setTimeout(r, 20));
}

async function queued(): Promise<OutboxItem[]> {
  const db = await getDB();
  return (await db.getAll(OUTBOX_STORE)) as OutboxItem[];
}

async function persistedCache(): Promise<unknown> {
  const db = await getDB();
  return db.get(QUERY_CACHE_STORE, 'tanstack');
}

beforeEach(async () => {
  await resetDBForTests();
  setOutboxUser(null);
  const db = await getDB();
  await db.clear(OUTBOX_STORE);
  await db.clear(QUERY_CACHE_STORE);
});

interface SyncHarness {
  sync: ReturnType<typeof createAuthSync>;
  notifyLost: ReturnType<typeof vi.fn>;
  dropOutbox: ReturnType<typeof vi.fn>;
  removeCache: ReturnType<typeof vi.fn>;
  clearQueries: ReturnType<typeof vi.fn>;
  stopPersister: ReturnType<typeof vi.fn>;
  setup: ReturnType<typeof vi.fn>;
  setups: string[];
}

async function makeSync(): Promise<SyncHarness> {
  const client = queryClient();
  const notifyLost = vi.fn();
  const dropOutboxSpy = vi.fn((u?: string | null) => dropOutbox(u));
  const removeCacheSpy = vi.fn(() => removePersistedCache());
  const clearQueries = vi.fn(() => client.clear());
  const stopPersister = vi.fn();
  const setups: string[] = [];
  const setup = vi.fn(async (_client: QueryClient, uid: string) => {
    setups.push(uid);
    return stopPersister;
  });
  const sync = createAuthSync(
    {
      setupPersistence: setup as unknown as (client: QueryClient, userId: string) => Promise<() => void>,
      removePersistedCache: removeCacheSpy,
      dropOutbox: dropOutboxSpy,
      setOutboxUser,
      clearQueries,
      notifyLost,
    },
    client,
  );
  return { sync, notifyLost, dropOutbox: dropOutboxSpy, removeCache: removeCacheSpy, clearQueries, stopPersister, setup, setups };
}

describe('authSync session loss', () => {
  it('session loss drops parked writes, wipes the cache and warns', async () => {
    const h = await makeSync();
    const db = await getDB();
    await db.put(OUTBOX_STORE, item('m-1', 'u-1'));
    await db.put(OUTBOX_STORE, item('m-2', 'u-1'));

    h.sync.handle('u-1'); // signed-in first (boot) — no discard
    h.sync.handle(undefined); // session gone
    await flush();

    expect(h.dropOutbox).toHaveBeenLastCalledWith('u-1');
    expect(h.removeCache).toHaveBeenCalled();
    expect(h.clearQueries).toHaveBeenCalled();
    expect(h.notifyLost).toHaveBeenLastCalledWith(2);
    expect(await queued()).toHaveLength(0);
  });

  it('first load with a dead session wipes persisted data but spares the in-memory cache', async () => {
    // Clearing the freshly-built in-memory cache at boot destroys live
    // query observers — a component whose observer lost its query never
    // re-renders again, so the session hosts would stay unmounted after login.
    const h = await makeSync();
    const db = await getDB();
    await db.put(OUTBOX_STORE, item('m-1', 'u-1'));

    await h.sync.handle(undefined); // /auth/me 401 on first load
    await flush();

    expect(h.clearQueries).not.toHaveBeenCalled();
    expect(h.dropOutbox).toHaveBeenCalledWith(undefined);
    expect(h.removeCache).toHaveBeenCalled();
    expect(h.notifyLost).toHaveBeenLastCalledWith(1);
    expect(await queued()).toHaveLength(0);
  });

  it('resolves only after the wipe so callers can re-render with a consistent cache', async () => {
    const h = await makeSync();
    h.sync.handle('u-1');
    await h.sync.handle(undefined);

    expect(h.clearQueries).toHaveBeenCalled();
    expect(h.removeCache).toHaveBeenCalled();
  });

  it('repeated null events clear only once', async () => {
    const h = await makeSync();
    const db = await getDB();
    await db.put(OUTBOX_STORE, item('m-1', 'u-1'));

    h.sync.handle(undefined); // first load, /auth/me 401
    h.sync.handle(undefined); // another null event
    await flush();

    expect(h.dropOutbox).toHaveBeenCalledTimes(1);
    expect(h.notifyLost).toHaveBeenCalledTimes(1);
    expect(h.notifyLost).toHaveBeenLastCalledWith(1);
  });

  it('does not warn when no changes were queued', async () => {
    const h = await makeSync();
    h.sync.handle('u-1');
    h.sync.handle(undefined);
    await flush();
    expect(h.notifyLost).not.toHaveBeenCalled();
  });
});

describe('authSync user switches', () => {
  it('drops the previous user’s outbox and swaps the persister subscription', async () => {
    const h = await makeSync();
    const db = await getDB();
    await db.put(OUTBOX_STORE, item('m-1', 'u-1'));

    h.sync.handle('u-1');
    await flush();
    expect(h.setup).toHaveBeenCalledTimes(1);
    expect(h.setups[0]).toBe('u-1');

    // Direct switch u-1 → u-2 (no logout): u-1's park is dropped, persister torn down.
    h.sync.handle('u-2');
    await flush();

    expect(h.dropOutbox).toHaveBeenLastCalledWith('u-1');
    expect(h.notifyLost).toHaveBeenLastCalledWith(1);
    expect(h.stopPersister).toHaveBeenCalled();
    expect(h.setup).toHaveBeenCalledTimes(2);
    expect(h.setups[1]).toBe('u-2');
    expect(await queued()).toHaveLength(0);
  });

  it('logout after a switch wipes the second user’s data', async () => {
    const h = await makeSync();
    const db = await getDB();
    await db.put(OUTBOX_STORE, item('m-2', 'u-2'));

    h.sync.handle('u-1');
    h.sync.handle('u-2');
    await flush();
    expect(await queued()).toHaveLength(1); // only u-1's park was dropped

    h.sync.handle(undefined);
    await flush();
    expect(h.dropOutbox).toHaveBeenLastCalledWith('u-2');
    expect(h.clearQueries).toHaveBeenCalled();
    expect(await queued()).toHaveLength(0);
  });
});

describe('authSync persistence', () => {
  it('writes the persisted cache for the signed-in user through the real persister', async () => {
    const client = new QueryClient();
    client.setQueryData(['spaces'], [{ id: 'sp-1' }]);
    await setupPersistence(client, 'u-1');
    client.setQueryData(['settings'], { theme: 'dark' });
    await new Promise((r) => setTimeout(r, 20));
    expect(await persistedCache()).toBeTruthy();
  });
});
