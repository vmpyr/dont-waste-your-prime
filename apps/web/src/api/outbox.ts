// Mutation outbox: FIFO sender over IndexedDB `outbox`,
// backoff 1s→30s, drop rules, conflict toast, pending-count subscribe.
import { create } from 'zustand';
import type { IDBPDatabase } from 'idb';
import { allEndpoints, type EndpointDefinition } from '@prime/contracts';
import { getDB, OUTBOX_STORE } from './db.ts';
import { api } from './client.ts';
import { useToasts } from '../state/toasts.ts';

export interface OutboxItem {
  /** Owner of the queued write — the sender only replays the current user's items. */
  userId?: string;
  mutationId: string;
  path: string;
  method: string;
  body?: Record<string, unknown>;
  params?: Record<string, unknown>;
  query?: Record<string, unknown>;
  baseVersion?: number;
  createdAt: number;
  attempts: number;
}

/** Why a queued write was rolled back (drives toast + pending-counter teardown). */
export type RollbackReason = 'error' | 'conflict' | 'not_found';

/** Per-mutation callbacks registered by the actions framework. */
export interface OutboxCallbacks {
  onSuccess?: (data: unknown, item: OutboxItem) => void;
  rollback?: (reason?: RollbackReason) => void;
}

/** Lifecycle hooks registered by the app (providers) via `startOutbox`. */
export interface OutboxHooks {
  /** Called when an item finishes without an in-memory callback (e.g. survived a page reload). */
  onOrphanSettled?: (item: OutboxItem) => void;
  /** Called when the server rejects a queued write with 401 (session expired). */
  onUnauthorized?: () => void;
}

const callbacks = new Map<string, OutboxCallbacks>();

export function registerCallbacks(mutationId: string, cb: OutboxCallbacks): void {
  callbacks.set(mutationId, cb);
}
export function unregisterCallbacks(mutationId: string): void {
  callbacks.delete(mutationId);
}

interface OutboxState {
  pendingCount: number;
  setPending: (n: number) => void;
}

export const useOutbox = create<OutboxState>((set) => ({
  pendingCount: 0,
  setPending: (pendingCount) => set({ pendingCount }),
}));

/** The signed-in user (set by auth sync); null stops the sender entirely. */
let currentUserId: string | null = null;

/** The online check and hooks active while `startOutbox` is running. */
let activeOnlineCheck: (() => boolean) | null = null;
let activeHooks: OutboxHooks = {};

export function setOutboxUser(userId: string | null): void {
  currentUserId = userId;
  void refreshPending();
  // If auth resolved while items were parked (e.g. after a reload where the
  // sender booted with nobody signed in), flush them immediately.
  if (userId != null && activeOnlineCheck && activeOnlineCheck()) {
    scheduleRetry(activeOnlineCheck, 0);
  }
}

async function refreshPending(): Promise<void> {
  const db = await getDB();
  const items = (await db.getAll(OUTBOX_STORE)) as OutboxItem[];
  const mine = currentUserId == null ? items : items.filter((i) => i.userId === currentUserId);
  useOutbox.getState().setPending(mine.length);
}

/** Only the current user's parked writes — never spin on other users' items. */
async function pendingItemsForCurrentUser(db: IDBPDatabase): Promise<OutboxItem[]> {
  const items = (await db.getAll(OUTBOX_STORE)) as OutboxItem[];
  if (currentUserId == null) return [];
  return items.filter((i) => i.userId === currentUserId);
}

/** Add an item and trigger a flush when online. */
export async function enqueue(item: OutboxItem): Promise<void> {
  const stamped: OutboxItem = { ...item, userId: currentUserId ?? undefined };
  const db = await getDB();
  await db.put(OUTBOX_STORE, stamped);
  await refreshPending();
  if (navigator.onLine || activeOnlineCheck?.()) void flushOnce();
}

/** Backoff ms from attempt count (1s→30s). */
export function backoffFor(attempts: number): number {
  return Math.min(1000 * 2 ** Math.min(attempts, 5), 30_000);
}

/** Whether an HTTP status means "drop": 4xx except conflict(409)/rate(429)/auth(401). */
export function isDropStatus(status: number): boolean {
  return status >= 400 && status < 500 && status !== 401 && status !== 409 && status !== 429;
}

/** Resolve the endpoint for an outbox item by method+path. */
export function resolveEndpoint(item: OutboxItem): EndpointDefinition | undefined {
  return allEndpoints.find((e) => e.method === item.method && e.path === item.path);
}

/** Send a single item; returns 'ok' | 'retry' | 'drop'. */
export async function sendItem(item: OutboxItem): Promise<'ok' | 'retry' | 'drop'> {
  const endpoint = resolveEndpoint(item);
  if (!endpoint) {
    callbacks.get(item.mutationId)?.rollback?.();
    return 'drop';
  }
  const input = { body: item.body, params: item.params, query: item.query };
  const result = await api(endpoint, input, { idempotencyKey: item.mutationId });

  if (result.conflict) {
    // Idempotency conflict (X-Prime-Conflict: overwritten) = the write already
    // landed; treat as success but surface that another write won.
    useToasts.getState().show({
      variant: 'warning',
      message: 'outbox.conflict',
      duration: 8000,
    });
    callbacks.get(item.mutationId)?.onSuccess?.(result.data, item);
    return 'ok';
  }
  callbacks.get(item.mutationId)?.onSuccess?.(result.data, item);
  return 'ok';
}

/**
 * One flush pass over the FIFO queue (mutation ids are UUIDv7 = time-ordered).
 * Passes are serialized: every kick awaits the previous pass, then re-reads the
 * queue, so a batch enqueue (14 undo actions) sends each item exactly once —
 * the old behaviour fired one concurrent pass per enqueue, replaying the whole
 * queue every time (N² requests, deduped only by idempotency keys).
 */
let flushChain: Promise<void> = Promise.resolve();

export async function flushOnce(): Promise<void> {
  if (currentUserId == null) return; // nobody signed in — the queue stays parked
  const prev = flushChain;
  let release: () => void = () => {};
  flushChain = new Promise((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    await runPass();
  } finally {
    release();
  }
}

async function runPass(): Promise<void> {
  const db = await getDB();
  const items = (await db.getAll(OUTBOX_STORE)) as OutboxItem[];
  for (const item of items) {
    // Only replay the current user's writes; other users' items stay parked.
    if (item.userId !== currentUserId) continue;
    const cb = callbacks.get(item.mutationId);
    let outcome: 'ok' | 'retry' | 'drop';
    try {
      outcome = await sendItem(item);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401) {
        // Session expired — an auth error, not a malformed mutation. Keep the
        // item parked and stop the pass; onUnauthorized re-verifies so authSync
        // clears the outbox (with the lost-changes toast) when the session is
        // truly gone, or re-auth keeps replaying once the token refreshes.
        activeHooks.onUnauthorized?.();
        await refreshPending();
        return;
      } else if (status === 409) {
        // State conflict (invalid transition, LWW conflict): retries can never
        // succeed — drop and reconcile (rollback decrements the pending counter).
        useToasts.getState().show({ variant: 'warning', message: 'outbox.conflict', duration: 8000 });
        cb?.rollback?.('conflict');
        outcome = 'drop';
      } else if (isDropStatus(status ?? 500)) {
        if (status === 404) {
          // 404 on an update = item deleted elsewhere.
          useToasts.getState().show({ variant: 'warning', message: 'outbox.deleted', duration: 8000 });
          cb?.rollback?.('not_found');
        } else {
          // Other 4xx (400/422/403) are validation/authorization errors.
          cb?.rollback?.('error');
        }
        outcome = 'drop';
      } else {
        // Transient network error / 5xx / 429: retry with backoff.
        outcome = 'retry';
      }
    }

    if (outcome === 'drop' || outcome === 'ok') {
      await db.delete(OUTBOX_STORE, item.mutationId);
      unregisterCallbacks(item.mutationId);
      // No in-memory callback (the item survived a page reload): let the app
      // reconcile caches, since SSE ignores this tab's own-origin events.
      if (!cb) activeHooks.onOrphanSettled?.(item);
    } else {
      const updated: OutboxItem = { ...item, attempts: item.attempts + 1 };
      await db.put(OUTBOX_STORE, updated);
      await refreshPending();
      // CRITICAL: if the queue was empty at boot, startOutbox already exited
      // with no timer. A transient network error here must schedule its own
      // retry or the item would sit parked until the next online/focus event.
      if (activeOnlineCheck) {
        scheduleRetry(activeOnlineCheck, backoffFor(updated.attempts - 1));
      }
      return; // stop this pass; next pass scheduled with backoff
    }
  }
  await refreshPending();
}

let flushTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Start the sender. Returns a cleanup that removes the reconnect listeners.
 * Besides the initial pass, the queue is kicked on `online` and when the tab
 * becomes visible/focused again — the sender alone sleeps while idle.
 */
export function startOutbox(onlineCheck: () => boolean, hooks?: OutboxHooks): () => void {
  activeOnlineCheck = onlineCheck;
  activeHooks = hooks ?? {};
  void refreshPending(); // accurate pending badge on (re)load
  void runSender(onlineCheck);
  const kick = () => {
    if (onlineCheck()) scheduleRetry(onlineCheck, 0);
  };
  window.addEventListener('online', kick);
  document.addEventListener('visibilitychange', kick);
  window.addEventListener('focus', kick);
  return () => {
    window.removeEventListener('online', kick);
    document.removeEventListener('visibilitychange', kick);
    window.removeEventListener('focus', kick);
    if (flushTimer) {
      window.clearTimeout(flushTimer);
      flushTimer = null;
    }
    activeOnlineCheck = null;
    activeHooks = {};
  };
}

/**
 * Remove one user's queued items (or the whole queue when `userId` is null).
 * Returns how many unsent changes were discarded — the caller decides whether
 * to warn. Used on logout, session loss and user switches.
 */
export async function dropOutbox(userId?: string | null): Promise<number> {
  const db = await getDB();
  const items = (await db.getAll(OUTBOX_STORE)) as OutboxItem[];
  const doomed = items.filter((i) => userId == null || i.userId === userId);
  for (const item of doomed) {
    await db.delete(OUTBOX_STORE, item.mutationId);
    unregisterCallbacks(item.mutationId);
  }
  await refreshPending();
  return doomed.length;
}

async function runSender(onlineCheck: () => boolean): Promise<void> {
  if (currentUserId == null) return;
  const db = await getDB();
  const mine = await pendingItemsForCurrentUser(db);
  if (mine.length === 0) return; // nothing of ours parked — no timer needed
  if (!onlineCheck()) {
    // Offline: park; the `online` event still wakes us immediately (delay 0).
    scheduleRetry(onlineCheck, 5000);
    return;
  }
  try {
    await flushOnce();
  } catch {
    /* keep queue; retry */
  }
  const remaining = await pendingItemsForCurrentUser(db);
  // If items remain and runPass didn't already schedule a retry, do it here.
  if (remaining.length > 0 && flushTimer == null) {
    scheduleRetry(onlineCheck, backoffFor(Math.max(0, (remaining[0]?.attempts ?? 1) - 1)));
  }
}

function scheduleRetry(onlineCheck: () => boolean, delay: number): void {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    // Clear before running so runSender's `flushTimer == null` check reflects
    // whether a NEW timer was scheduled during flushOnce (not this one).
    flushTimer = null;
    void runSender(onlineCheck);
  }, delay);
}

/** Test-only: expose for driving with fake timers. */
export function __scheduleRetryForTests(onlineCheck: () => boolean, delay: number): void {
  scheduleRetry(onlineCheck, delay);
}