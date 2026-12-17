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
  /** Feed the resolved user id (`undefined` when `/auth/me` came back null).
   *  Resolves `true` when the id transitioned (and any wipes it triggered ran), so
   *  callers can re-render once — a re-render lets observers re-attach to the
   *  current cache, but must not be repeated for no-op events (it would loop). */
  handle: (uid: string | undefined) => Promise<boolean>;
  /** Tear down the active persister subscription. */
  dispose: () => void;
}

export function createAuthSync(opts: AuthSyncOptions, queryClient: QueryClient): AuthSync {
  let lastUserId: string | undefined;
  let initialized = false;
  let stopPersistence: (() => void) | null = null;

  async function discardUserData(userId: string | undefined, notify: boolean, clearMemory: boolean): Promise<void> {
    const dropped = await opts.dropOutbox(userId);
    if (notify && dropped > 0) opts.notifyLost(dropped);
    if (clearMemory) opts.clearQueries();
    await opts.removePersistedCache();
  }

  return {
    async handle(uid) {
      const prev = lastUserId;
      // First event and every real change run; identical states are a no-op so
      // repeated null events (expired session) don't re-clear repeatedly.
      if (initialized && uid === prev) return false;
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
          await discardUserData(prev, true, true);
        }
        void opts.setupPersistence(queryClient, uid).then((unsub) => {
          stopPersistence?.();
          stopPersistence = unsub;
        });
        return true;
      }

      // Session gone (logout, expiry or a first load with a dead session):
      // wipe the persisted cache and every parked offline write. On a first
      // load nobody was signed in, so the freshly-built in-memory cache is
      // left alone — clearing it would destroy live query observers, and a
      // component whose observer lost its query under it never re-renders
      // (leaving e.g. the session hosts unmounted after a later login).
      stopPersistence?.();
      stopPersistence = null;
      await discardUserData(prev, true, prev !== undefined);
      return true;
    },
    dispose() {
      stopPersistence?.();
      stopPersistence = null;
    },
  };
}
