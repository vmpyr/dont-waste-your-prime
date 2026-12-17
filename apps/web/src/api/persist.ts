// IndexedDB query persister: whitelist roots, 7d maxAge, buster = app version +
// user id. Only successful queries are dehydrated; error/failure fields that
// IndexedDB can't clone are stripped before writing.
import {
  persistQueryClient,
  type Persister,
  type PersistedClient,
} from '@tanstack/query-persist-client-core';
import type { QueryClient } from '@tanstack/react-query';
import { QUERY_CACHE_STORE, getDB } from './db.ts';
import { PERSISTED_ROOTS } from './queryKeys.ts';

export const PERSIST_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const APP_VERSION = '0.0.0';
const CACHE_KEY = 'tanstack';

function buster(userId?: string): string {
  return `${APP_VERSION}:${userId ?? 'anon'}`;
}

/** Drop fields that throw DataCloneError in IndexedDB (e.g. Error instances). */
function sanitize(client: PersistedClient): PersistedClient {
  return {
    ...client,
    clientState: {
      ...client.clientState,
      queries: client.clientState.queries.map((query) => ({
        ...query,
        state: {
          ...query.state,
          fetchFailureReason: null,
          fetchMeta: null,
        },
      })),
    },
  };
}

export function createIdbPersister(): Persister {
  return {
    async persistClient(client: PersistedClient) {
      const db = await getDB();
      await db.put(QUERY_CACHE_STORE, sanitize(client), CACHE_KEY);
    },
    async restoreClient(): Promise<PersistedClient | undefined> {
      const db = await getDB();
      const client = (await db.get(QUERY_CACHE_STORE, CACHE_KEY)) as PersistedClient | undefined;
      if (!client) return undefined;
      // A reload must not trust the restored data as fresh: mark every query
      // stale so its first observer refetches in the background (the cached
      // value still renders instantly for the offline shell, but a view left
      // open in another tab can't go stale against the server).
      return {
        ...client,
        clientState: {
          ...client.clientState,
          queries: client.clientState.queries.map((q) => ({
            ...q,
            state: { ...q.state, dataUpdatedAt: 0 },
          })),
        },
      };
    },
    removeClient() {
      void getDB().then((db) => db.delete(QUERY_CACHE_STORE, CACHE_KEY));
    },
  };
}

function isWhitelisted(key: readonly unknown[]): boolean {
  return PERSISTED_ROOTS.includes(key[0] as (typeof PERSISTED_ROOTS)[number]);
}

/**
 * Attach persistence to a QueryClient with a buster tied to the user id.
 * Resolves with the unsubscribe so a user switch can tear the old watch down.
 */
export async function setupPersistence(queryClient: QueryClient, userId?: string): Promise<() => void> {
  const [unsubscribe, restorePromise] = persistQueryClient({
    queryClient,
    persister: createIdbPersister(),
    maxAge: PERSIST_MAX_AGE,
    buster: buster(userId),
    dehydrateOptions: {
      shouldDehydrateQuery: (query) => query.state.status === 'success' && isWhitelisted(query.queryKey),
    },
  });
  await restorePromise;
  return unsubscribe;
}

/** Remove the persisted query cache (on logout / user change). */
export async function removePersistedCache(): Promise<void> {
  const db = await getDB();
  await db.delete(QUERY_CACHE_STORE, CACHE_KEY);
}
