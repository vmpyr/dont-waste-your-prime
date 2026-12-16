// Shared IndexedDB `prime`: queryCache + outbox stores.
import { openDB, type IDBPDatabase } from 'idb';

export const DB_NAME = 'prime';
export const OUTBOX_STORE = 'outbox';
export const QUERY_CACHE_STORE = 'queryCache';

let dbPromise: Promise<IDBPDatabase> | null = null;

export function getDB(): Promise<IDBPDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = openDB(DB_NAME, 1, {
    upgrade(db) {
      db.createObjectStore(QUERY_CACHE_STORE);
      db.createObjectStore(OUTBOX_STORE, { keyPath: 'mutationId' });
    },
  });
  return dbPromise;
}

/** For tests: open against a provided (fake-indexeddb) database instance. */
export function setDBForTests(db: IDBPDatabase): void {
  dbPromise = Promise.resolve(db);
}

export async function resetDBForTests(): Promise<void> {
  dbPromise = null;
}