import type { QueryClient } from '@tanstack/react-query';

/**
 * Auth-state transitions for the providers' resync loop, extracted so the
 * IndexedDB/outbox behaviour (per-user flushing, logout clearing, persister
 * teardown) can be unit-tested with fake-indexeddb.
 *
 * Rules:
 * - The sender stops whenever nobody is signed in; queued writes replay only
 *   under the user they were created by.
 * - On session loss (logout, expiry, disabled account) the persisted query
 *   cache and parked offline writes are wiped — with a toast if any unsent
 *   changes were discarded.
 * - On a direct user switch (no logout in between) the previous user's parked
 *   writes are dropped and the old persister subscription is torn down before
 *   the new one hydrates.
 */
export interface AuthSyncOptions {
  setupPersistence: (client: QueryClient, userId: string) => Promise<() => void>;
  removePersistedCache: () => Promise<void>;
  /** Remove queued writes for `userId` (null = every user); returns the count dropped. */
  dropOutbox: (userId?: string | null) => Promise<number>;
  setOutboxUser: (userId: string | null) => void;
  clearQueries: () => void;
  /** Called with the number of unsent changes that were discarded. */
  notifyLost: (count: number) => void;
}

export interface AuthSync {
  /** Feed the resolved user id (`undefined` when `/auth/me` came back null). */
  handle: (uid: string | undefined) => void;
  /** Tear down the active persister subscription. */
  dispose: () => void;
}

export function createAuthSync(opts: AuthSyncOptions, queryClient: QueryClient): AuthSync {
  let lastUserId: string | undefined;
  let initialized = false;
  let stopPersistence: (() => void) | null = null;

  async function discardUserData(userId: string | undefined, notify: boolean): Promise<void> {
    const dropped = await opts.dropOutbox(userId);
    if (notify && dropped > 0) opts.notifyLost(dropped);
    opts.clearQueries();
    await opts.removePersistedCache();
  }

  return {
    handle(uid) {
      const prev = lastUserId;
      // First event and every real change run; identical states are a no-op so
      // repeated null events (expired session) don't re-clear repeatedly.
      if (initialized && uid === prev) return;
      initialized = true;
      lastUserId = uid;
      opts.setOutboxUser(uid ?? null);

      if (uid) {
        if (prev !== undefined) {
          // Direct A→B switch without a logout: A's parked writes must never
          // replay under B's session, and A's persister watch must stop before
          // B's cache hydrates.
          stopPersistence?.();
          stopPersistence = null;
          void discardUserData(prev, true);
        }
        void opts.setupPersistence(queryClient, uid).then((unsub) => {
          stopPersistence?.();
          stopPersistence = unsub;
        });
        return;
      }

      // Session gone (logout, expiry or first load with a dead session):
      // wipe the in-memory + persisted cache and every parked offline write.
      stopPersistence?.();
      stopPersistence = null;
      void discardUserData(prev, true);
    },
    dispose() {
      stopPersistence?.();
      stopPersistence = null;
    },
  };
}
