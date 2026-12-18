// IndexedDB query persister: whitelist roots, 7d maxAge, buster = app version +
// user id. Only successful queries are dehydrated; error/failure fields that
// IndexedDB can't clone are stripped before writing.
import {
  dehydrate,
  hydrate,
  type Query,
  type QueryClient,
} from '@tanstack/react-query';
import {
  persistQueryClient,
  type Persister,
  type PersistedClient,
} from '@tanstack/query-persist-client-core';
import type { MeResponse } from '@prime/contracts';
import { QUERY_CACHE_STORE, getDB } from './db.ts';
import { PERSISTED_ROOTS } from './queryKeys.ts';

export const PERSIST_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const APP_VERSION = '0.0.0';
const CACHE_KEY = 'tanstack';

/** User id the persisted cache is currently buster-scoped to (null = none). */
let currentPersistedUserId: string | null = null;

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
            // dataUpdatedAt: 1 (epoch 1ms, still ~56y stale) so staleTime always
            // triggers a background refetch when online, yet `1 > 0` means
            // TanStack v5 `hydrate()` populates pending queries whose own
            // dataUpdatedAt is 0 (0 >= 0 would skip them).
            state: { ...q.state, dataUpdatedAt: 1 },
          })),
        },
      };
    },
    removeClient() {
      void getDB().then((db) => db.delete(QUERY_CACHE_STORE, CACHE_KEY));
    },
  };
}

/** Whitelisted persisted roots (PERSISTED_ROOTS) plus `instance`. */
function isWhitelisted(key: readonly unknown[]): boolean {
  return (
    PERSISTED_ROOTS.includes(key[0] as (typeof PERSISTED_ROOTS)[number]) ||
    key[0] === 'instance'
  );
}

/** Whether a query should be dehydrated: successful + whitelisted. `['me']` is
 *  persisted only when its data is non-null (never the anon `null` shape). */
function shouldDehydrateQuery(query: Query): boolean {
  if (query.state.status !== 'success') return false;
  if (query.queryKey.length === 1 && query.queryKey[0] === 'me') {
    return (query.state.data as MeResponse | null | undefined) != null;
  }
  return isWhitelisted(query.queryKey);
}

/**
 * Attach persistence to a QueryClient with a buster tied to the user id.
 * Resolves with the unsubscribe so a user switch can tear the old watch down.
 */
export async function setupPersistence(queryClient: QueryClient, userId?: string): Promise<() => void> {
  currentPersistedUserId = userId ?? null;
  const [unsubscribe, restorePromise] = persistQueryClient({
    queryClient,
    persister: createIdbPersister(),
    maxAge: PERSIST_MAX_AGE,
    buster: buster(userId),
    dehydrateOptions: {
      shouldDehydrateQuery,
    },
  });
  await restorePromise;
  return unsubscribe;
}

/** Remove the persisted query cache (on logout / user change). */
export async function removePersistedCache(): Promise<void> {
  currentPersistedUserId = null;
  const db = await getDB();
  await db.delete(QUERY_CACHE_STORE, CACHE_KEY);
}

/**
 * Persist successful whitelisted queries immediately (bypassing TanStack's
 * ~1s throttle) so an offline reload right after an optimistic write preserves
 * it. No-op when no user cache is active.
 */
export async function flushPersistedCache(queryClient: QueryClient): Promise<void> {
  if (currentPersistedUserId == null) return;
  const clientState = dehydrate(queryClient, { shouldDehydrateQuery });
  const client: PersistedClient = {
    buster: buster(currentPersistedUserId),
    timestamp: Date.now(),
    clientState,
  };
  await createIdbPersister().persistClient(client);
}

/**
 * Hydrate the persisted cache into `queryClient` if a fresh-enough cache for a
 * real user exists. Returns the user id it was scoped to, or null.
 */
export async function hydrateOfflineCache(queryClient: QueryClient): Promise<string | null> {
  const client = await createIdbPersister().restoreClient();
  if (!client) return null;
  if (Date.now() - client.timestamp > PERSIST_MAX_AGE) return null;
  if (!client.buster.startsWith(`${APP_VERSION}:`)) return null;
  const uid = client.buster.slice(`${APP_VERSION}:`.length);
  if (!uid || uid === 'anon') return null;
  hydrate(queryClient, client.clientState);
  currentPersistedUserId = uid;
  return uid;
}

let hydratedFor: Promise<string | null> | null = null;

/** Memoized one-shot hydration so route guards await it exactly once. */
export function ensureHydrated(queryClient: QueryClient): Promise<string | null> {
  if (!hydratedFor) {
    hydratedFor = hydrateOfflineCache(queryClient).catch((err) => {
      console.error('failed to hydrate offline cache', err);
      hydratedFor = null;
      return null;
    });
  }
  return hydratedFor;
}