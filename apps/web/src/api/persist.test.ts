import 'fake-indexeddb/auto';
import { QueryClient } from '@tanstack/react-query';
import type { PersistedClient } from '@tanstack/query-persist-client-core';
import { VERSION } from '@prime/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { QUERY_CACHE_STORE, getDB, resetDBForTests } from './db.ts';
import {
  createIdbPersister,
  flushPersistedCache,
  hydrateOfflineCache,
  PERSIST_MAX_AGE,
  setupPersistence,
} from './persist.ts';

async function storedClient(): Promise<PersistedClient | undefined> {
  const db = await getDB();
  return (await db.get(QUERY_CACHE_STORE, 'tanstack')) as PersistedClient | undefined;
}

/** Build a dehydrated query for tests. */
function q(
  queryKey: readonly unknown[],
  data: unknown,
  now: number,
): PersistedClient['clientState']['queries'][number] {
  return {
    queryKey: queryKey as string[],
    queryHash: JSON.stringify(queryKey),
    dehydratedAt: now,
    state: {
      status: 'success',
      data,
      dataUpdateCount: 1,
      dataUpdatedAt: now,
      error: null,
      errorUpdateCount: 0,
      errorUpdatedAt: 0,
      fetchFailureCount: 0,
      fetchFailureReason: null,
      fetchMeta: null,
      isInvalidated: false,
    },
  } as unknown as PersistedClient['clientState']['queries'][number];
}

beforeEach(async () => {
  await resetDBForTests();
  const db = await getDB();
  await db.clear(QUERY_CACHE_STORE);
});

describe('persistence', () => {
  it('persists only successful whitelisted queries (pending ones carry a non-cloneable promise)', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['spaces'], [{ id: 'sp-exam' }]);
    // Pending query that never resolves — must not be dehydrated.
    void queryClient.prefetchQuery({
      queryKey: ['calendar', '2026-12-14', '2026-12-20'],
      queryFn: () => new Promise<never>(() => {}),
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    await setupPersistence(queryClient, 'user-1');
    // The persister writes on cache changes; trigger one, then let it flush.
    queryClient.setQueryData(['settings'], { theme: 'dark' });
    await new Promise((resolve) => setTimeout(resolve, 0));

    const stored = await storedClient();
    expect(stored?.buster).toBe(`${VERSION}:user-1`);
    const keys = stored?.clientState.queries.map((q) => q.queryKey) ?? [];
    expect(keys).toContainEqual(['spaces']);
    expect(keys).toContainEqual(['settings']);
    // The never-resolving pending calendar query must not be persisted.
    expect(keys.some((k) => k[0] === 'calendar')).toBe(false);
  });

  it('restores persisted queries marked stale so they refetch on mount', async () => {
    const client: PersistedClient = {
      clientState: {
        mutations: [],
        queries: [
          {
            queryKey: ['spaces'],
            queryHash: '["spaces"]',
            dehydratedAt: Date.now(),
            state: {
              status: 'success',
              data: [{ id: 'sp-1' }],
              dataUpdateCount: 1,
              dataUpdatedAt: Date.now(),
              error: null,
              errorUpdateCount: 0,
              errorUpdatedAt: 0,
              fetchFailureCount: 0,
              fetchFailureReason: null,
              fetchMeta: null,
              isInvalidated: false,
            },
          } as unknown as PersistedClient['clientState']['queries'][number],
        ],
      },
      timestamp: Date.now(),
      buster: `${VERSION}:user-1`,
    };
    const persister = createIdbPersister();
    await persister.persistClient(client);

    const restored = await persister.restoreClient();
    expect(restored?.clientState.queries[0]?.state.dataUpdatedAt).toBe(1);
  });

  it('strips non-cloneable error fields before writing', async () => {
    const persister = createIdbPersister();
    const client: PersistedClient = {
      clientState: {
        mutations: [],
        queries: [
          {
            queryKey: ['spaces'],
            queryHash: '["spaces"]',
            dehydratedAt: Date.now(),
            state: {
              status: 'success',
              data: [],
              dataUpdateCount: 1,
              dataUpdatedAt: Date.now(),
              error: null,
              errorUpdateCount: 0,
              errorUpdatedAt: 0,
              fetchFailureCount: 1,
              fetchFailureReason: new Error('boom'),
              fetchMeta: null,
              isInvalidated: false,
            },
          } as unknown as PersistedClient['clientState']['queries'][number],
        ],
      },
      timestamp: Date.now(),
      buster: `${VERSION}:user-1`,
    };

    await persister.persistClient(client);

    const stored = await storedClient();
    expect(stored?.clientState.queries[0]?.state.fetchFailureReason).toBeNull();
  });

  it('hydrateOfflineCache restores persisted roots and returns the user id', async () => {
    const now = Date.now();
    const client: PersistedClient = {
      clientState: {
        mutations: [],
        queries: [
          q(['me'], { user: { id: 'user-1' } }, now),
          q(['instance'], { setupDone: true }, now),
          q(['spaces'], [{ id: 'sp-1' }], now),
          q(['tasks', 'unscheduled'], [{ id: 't-1' }], now),
        ],
      },
      timestamp: now,
      buster: `${VERSION}:user-1`,
    };
    await createIdbPersister().persistClient(client);

    const queryClient = new QueryClient();
    const uid = await hydrateOfflineCache(queryClient);

    expect(uid).toBe('user-1');
    expect(queryClient.getQueryData(['me'])).toEqual({ user: { id: 'user-1' } });
    expect(queryClient.getQueryData(['instance'])).toEqual({ setupDone: true });
    expect(queryClient.getQueryData(['spaces'])).toEqual([{ id: 'sp-1' }]);
    expect(queryClient.getQueryData(['tasks', 'unscheduled'])).toEqual([{ id: 't-1' }]);
  });

  it('hydrate() populates a pending ["me"] query on offline reload', async () => {
  // A cache from a previous signed-in session.
  const now = Date.now();
  await createIdbPersister().persistClient({
    clientState: {
      mutations: [],
      queries: [q(['me'], { user: { id: 'user-1' } }, now)],
    },
    timestamp: now,
    buster: `${VERSION}:user-1`,
  });

  // Providers mount <SessionScoped> -> useMe() before router.beforeLoad runs
  // ensureHydrated, leaving a pending ['me'] query with dataUpdatedAt === 0.
  // v5 hydrate() would skip it (0 >= 0) without the dataUpdatedAt: 1 fix.
  const queryClient = new QueryClient();
  void queryClient.prefetchQuery({
    queryKey: ['me'],
    queryFn: () => new Promise<never>(() => {}),
  });
  await new Promise((resolve) => setTimeout(resolve, 0));

  const uid = await hydrateOfflineCache(queryClient);
  expect(uid).toBe('user-1');
  expect(queryClient.getQueryData(['me'])).toEqual({ user: { id: 'user-1' } });
});

it('hydrateOfflineCache ignores expired and anon caches', async () => {
    const persister = createIdbPersister();
    const now = Date.now();

    // Expired.
    await persister.persistClient({
      clientState: { mutations: [], queries: [q(['spaces'], [], now)] },
      timestamp: now - (PERSIST_MAX_AGE + 1),
      buster: `${VERSION}:user-1`,
    });
    let queryClient = new QueryClient();
    expect(await hydrateOfflineCache(queryClient)).toBeNull();
    expect(queryClient.getQueryData(['spaces'])).toBeUndefined();

    // Anon (no real user) — must not hydrate into an app cache.
    await persister.persistClient({
      clientState: { mutations: [], queries: [q(['spaces'], [], now)] },
      timestamp: now,
      buster: `${VERSION}:anon`,
    });
    queryClient = new QueryClient();
    expect(await hydrateOfflineCache(queryClient)).toBeNull();
    expect(queryClient.getQueryData(['spaces'])).toBeUndefined();
  });

  it('never persists ["me"] when its data is null', async () => {
    const queryClient = new QueryClient();
    await setupPersistence(queryClient, 'user-1');
    queryClient.setQueryData(['me'], null);
    await flushPersistedCache(queryClient);

    const stored = await storedClient();
    const keys = stored?.clientState.queries.map((qq) => qq.queryKey) ?? [];
    expect(keys).not.toContainEqual(['me']);
  });

  it('flushPersistedCache writes optimistic cache updates immediately', async () => {
    const queryClient = new QueryClient();
    await setupPersistence(queryClient, 'user-1');
    // An optimistic patch that hasn't hit TanStack's ~1s throttle yet.
    queryClient.setQueryData(['tasks', 'unscheduled'], [{ id: 't-opt' }]);
    await flushPersistedCache(queryClient);

    const stored = await storedClient();
    const keys = stored?.clientState.queries.map((qq) => qq.queryKey) ?? [];
    expect(keys).toContainEqual(['tasks', 'unscheduled']);
  });
});