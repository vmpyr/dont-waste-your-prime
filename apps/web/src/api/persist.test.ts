import 'fake-indexeddb/auto';
import { QueryClient } from '@tanstack/react-query';
import type { PersistedClient } from '@tanstack/query-persist-client-core';
import { beforeEach, describe, expect, it } from 'vitest';
import { QUERY_CACHE_STORE, getDB, resetDBForTests } from './db.ts';
import { createIdbPersister, setupPersistence } from './persist.ts';

async function storedClient(): Promise<PersistedClient | undefined> {
  const db = await getDB();
  return (await db.get(QUERY_CACHE_STORE, 'tanstack')) as PersistedClient | undefined;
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
    expect(stored?.buster).toBe('0.0.0:user-1');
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
      buster: '0.0.0:user-1',
    };
    const persister = createIdbPersister();
    await persister.persistClient(client);

    const restored = await persister.restoreClient();
    expect(restored?.clientState.queries[0]?.state.dataUpdatedAt).toBe(0);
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
      buster: '0.0.0:user-1',
    };

    await persister.persistClient(client);

    const stored = await storedClient();
    expect(stored?.clientState.queries[0]?.state.fetchFailureReason).toBeNull();
  });
});