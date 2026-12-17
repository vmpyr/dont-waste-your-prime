import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@prime/contracts';
import { api as clientApi } from './client.ts';
import { getDB, OUTBOX_STORE, resetDBForTests } from './db.ts';
import {
  backoffFor,
  dropOutbox,
  enqueue,
  flushOnce,
  isDropStatus,
  registerCallbacks,
  setOutboxUser,
  startOutbox,
  type OutboxItem,
} from './outbox.ts';

vi.mock('./client.ts', () => ({ api: vi.fn(), getClientId: () => 'tab-1' }));

const apiMock = vi.mocked(clientApi);
const item = (mutationId: string, userId = 'u-1'): OutboxItem => ({
  userId,
  mutationId,
  path: '/tasks/:id',
  method: 'PATCH',
  body: { title: 'x' },
  params: { id: 't-1' },
  createdAt: Date.now(),
  attempts: 0,
});

beforeEach(async () => {
  await resetDBForTests();
  apiMock.mockReset();
  setOutboxUser('u-1');
  // Force offline so `enqueue` doesn't auto-flush; tests drive flushOnce directly.
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
  // fake-indexeddb persists across tests, so clear the store each time.
  const db = await getDB();
  await db.clear(OUTBOX_STORE);
});

afterEach(() => {
  setOutboxUser(null);
  vi.restoreAllMocks();
});

describe('outbox helpers', () => {
  it('backs off 1s→30s', () => {
    expect(backoffFor(0)).toBe(1000);
    expect(backoffFor(1)).toBe(2000);
    expect(backoffFor(5)).toBe(30000);
    expect(backoffFor(10)).toBe(30000);
  });

  it('drops 4xx except conflict(409) and rate(429)', () => {
    expect(isDropStatus(400)).toBe(true);
    expect(isDropStatus(404)).toBe(true);
    expect(isDropStatus(409)).toBe(false);
    expect(isDropStatus(429)).toBe(false);
    expect(isDropStatus(500)).toBe(false);
  });
});

describe('outbox sender', () => {
  it('sends FIFO in order and removes on success', async () => {
    apiMock.mockResolvedValue({ data: { title: 'x' }, conflict: false, headers: new Headers() });
    const order: string[] = [];
    registerCallbacks('m-1', { onSuccess: () => order.push('m-1') });
    registerCallbacks('m-2', { onSuccess: () => order.push('m-2') });

    await enqueue(item('m-1'));
    await enqueue(item('m-2'));
    await flushOnce();

    expect(order).toEqual(['m-1', 'm-2']);
    const db = await getDB();
    expect(await db.count(OUTBOX_STORE)).toBe(0);
  });

  it('serializes concurrent flushes: every queued item is sent exactly once', async () => {
    apiMock.mockResolvedValue({ data: { title: 'x' }, conflict: false, headers: new Headers() });
    const db = await getDB();
    for (let i = 0; i < 10; i++) await db.put(OUTBOX_STORE, item(`m-c${i}`));

    // Ten kicks at once (10 enqueues each fire `void flushOnce()`).
    await Promise.all(Array.from({ length: 10 }, () => flushOnce()));

    // Without the serialization each pass re-read the full queue and resent
    // every item (10 items × 10 passes = 100 sends).
    expect(apiMock).toHaveBeenCalledTimes(10);
    expect(await db.count(OUTBOX_STORE)).toBe(0);
  });

  it('drops on 4xx and runs rollback', async () => {
    const rollback = vi.fn();
    registerCallbacks('m-3', { rollback });
    apiMock.mockRejectedValue(new ApiError('validation', 'bad'));

    await enqueue(item('m-3'));
    await flushOnce();

    expect(rollback).toHaveBeenCalled();
    const db = await getDB();
    expect(await db.count(OUTBOX_STORE)).toBe(0);
  });

  it('keeps the item on 429 (retry)', async () => {
    apiMock.mockRejectedValue(new ApiError('rate_limited', 'slow down'));

    await enqueue(item('m-4'));
    await flushOnce();

    const db = await getDB();
    expect(await db.count(OUTBOX_STORE)).toBe(1);
  });

  it('treats a conflict header as success and runs onSuccess', async () => {
    const onSuccess = vi.fn();
    registerCallbacks('m-5', { onSuccess });
    apiMock.mockResolvedValue({ data: { title: 'x' }, conflict: true, headers: new Headers() });

    await enqueue(item('m-5'));
    await flushOnce();

    expect(onSuccess).toHaveBeenCalled();
    const db = await getDB();
    expect(await db.count(OUTBOX_STORE)).toBe(0);
  });

  it('flushes pending items when the browser reconnects (online event)', async () => {
    apiMock.mockResolvedValue({ data: { title: 'x' }, conflict: false, headers: new Headers() });
    const db = await getDB();
    await db.put(OUTBOX_STORE, item('m-6'));

    // Idle while offline (the initial sender pass must not flush).
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    const stop = startOutbox(() => navigator.onLine);
    await new Promise((r) => setTimeout(r, 30));
    expect(apiMock).not.toHaveBeenCalled();

    // Reconnecting fires `online`; the sender wakes and flushes the queue.
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    window.dispatchEvent(new Event('online'));
    await new Promise((r) => setTimeout(r, 50));

    expect(apiMock).toHaveBeenCalled();
    expect(await db.count(OUTBOX_STORE)).toBe(0);
    stop();
  });

  it('wakes the sender on visibilitychange/focus', async () => {
    apiMock.mockResolvedValue({ data: { title: 'x' }, conflict: false, headers: new Headers() });
    const db = await getDB();
    await db.put(OUTBOX_STORE, item('m-7'));

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    const stop = startOutbox(() => navigator.onLine);
    await new Promise((r) => setTimeout(r, 30));
    expect(apiMock).not.toHaveBeenCalled();

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
    await new Promise((r) => setTimeout(r, 50));

    expect(apiMock).toHaveBeenCalled();
    expect(await db.count(OUTBOX_STORE)).toBe(0);
    stop();
  });

  it('stamps the current user on enqueue and only replays that user’s items', async () => {
    apiMock.mockResolvedValue({ data: { title: 'x' }, conflict: false, headers: new Headers() });
    const db = await getDB();
    setOutboxUser('u-2');
    await enqueue(item('m-a', 'u-2'));
    setOutboxUser('u-1');
    await enqueue(item('m-b', 'u-1'));
    // A third item for another user parks as-is.
    setOutboxUser('u-3');
    await enqueue(item('m-c', 'u-3'));

    // Flushing as u-1 sends only u-1's write.
    setOutboxUser('u-1');
    await flushOnce();
    expect(apiMock).toHaveBeenCalledTimes(1);
    expect(await db.get(OUTBOX_STORE, 'm-b')).toBeUndefined(); // sent + removed
    expect(await db.get(OUTBOX_STORE, 'm-a')).toBeTruthy(); // parked
    expect(await db.get(OUTBOX_STORE, 'm-c')).toBeTruthy(); // parked
  });

  it('does not flush while nobody is signed in', async () => {
    apiMock.mockResolvedValue({ data: { title: 'x' }, conflict: false, headers: new Headers() });
    const db = await getDB();
    setOutboxUser(null);
    await enqueue(item('m-d'));
    await flushOnce();
    expect(apiMock).not.toHaveBeenCalled();
    expect(await db.count(OUTBOX_STORE)).toBe(1);
  });

  it('drops one user’s items and reports how many were discarded', async () => {
    const db = await getDB();
    await db.put(OUTBOX_STORE, item('m-1', 'u-1'));
    await db.put(OUTBOX_STORE, item('m-2', 'u-1'));
    await db.put(OUTBOX_STORE, item('m-3', 'u-2'));

    const dropped = await dropOutbox('u-1');
    expect(dropped).toBe(2);
    expect(await db.get(OUTBOX_STORE, 'm-1')).toBeUndefined();
    expect(await db.get(OUTBOX_STORE, 'm-3')).toBeTruthy();

    // userId null clears everything.
    const all = await dropOutbox(null);
    expect(all).toBe(1);
    expect(await db.count(OUTBOX_STORE)).toBe(0);
  });
});