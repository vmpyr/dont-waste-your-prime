// IndexedDB query persister: whitelist roots, 7d maxAge,
// buster = app version + user id.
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

export function createIdbPersister(): Persister {
  return {
    async persistClient(client: PersistedClient) {
      const db = await getDB();
      await db.put(QUERY_CACHE_STORE, client, CACHE_KEY);
    },
    async restoreClient(): Promise<PersistedClient | undefined> {
      const db = await getDB();
      return (await db.get(QUERY_CACHE_STORE, CACHE_KEY)) as PersistedClient | undefined;
    },
    removeClient() {
      void getDB().then((db) => db.delete(QUERY_CACHE_STORE, CACHE_KEY));
    },
  };
}

function isWhitelisted(key: readonly unknown[]): boolean {
  return PERSISTED_ROOTS.includes(key[0] as (typeof PERSISTED_ROOTS)[number]);
}

/** Attach persistence to a QueryClient with a buster tied to the user id. */
export function setupPersistence(queryClient: QueryClient, userId?: string): void {
  void persistQueryClient({
    queryClient,
    persister: createIdbPersister(),
    maxAge: PERSIST_MAX_AGE,
    buster: buster(userId),
    dehydrateOptions: {
      shouldDehydrateQuery: (query) => isWhitelisted(query.queryKey),
    },
  });
}

/** Remove the persisted query cache (on logout / user change). */
export async function removePersistedCache(): Promise<void> {
  const db = await getDB();
  await db.delete(QUERY_CACHE_STORE, CACHE_KEY);
}