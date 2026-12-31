import { InjectionToken } from '@angular/core';
import type { Query } from '@tanstack/angular-query';
import type { PersistedClient, Persister } from '@tanstack/angular-query-persist-client';
import {
  LEGACY_SERVER_CACHE_STORAGE_KEYS,
  QUERY_CACHE_DB_NAME,
  QUERY_CACHE_DB_VERSION,
  QUERY_CACHE_KEY,
  QUERY_CACHE_STORE_NAME,
  TIER_2_GC_TIME,
  TIER_2_KEY_PREFIXES,
  TRIMMED_INFINITE_KEY_PREFIXES,
} from '@constants';
import { openIndexedDb, readIndexedDbValue, writeIndexedDbRequest } from '@shared/indexed-db';
import {
  consumePrefetchedQueryCache,
  createCoalescedPersistQueue,
  isMultiPageInfiniteData,
  resolveIndexedDb,
  resolveLocalStorage,
} from './query-persistence.helpers';

export type QueryRestorationStatus = 'restoring' | 'restored' | 'error';

export const QUERY_PERSISTER = new InjectionToken<Persister>('QUERY_PERSISTER');

export type PersistenceTier = 1 | 2;

export function isTier2Query(query: Query): boolean {
  if (query.meta?.['tier'] === 1) return false;
  return TIER_2_KEY_PREFIXES.has(query.queryKey[0]);
}

export function isExpiredTier2Query(query: Query, now = Date.now()): boolean {
  if (!isTier2Query(query)) return false;
  return query.state.dataUpdatedAt > 0 && now - query.state.dataUpdatedAt > TIER_2_GC_TIME;
}

export function shouldDehydrateQuery(query: Query): boolean {
  return (
    query.state.status === 'success' &&
    query.meta?.['persist'] === true &&
    !isExpiredTier2Query(query)
  );
}

export function persistedClientSignature(client: PersistedClient): string {
  const parts: string[] = [client.buster];
  for (const query of client.clientState.queries) {
    const tier = query.meta?.['tier'] ?? '';
    parts.push(
      `${query.queryHash}:${query.state.dataUpdatedAt}:${query.state.dataUpdateCount}:${query.state.status}:${query.state.isInvalidated ? 1 : 0}:${String(tier)}`,
    );
  }
  return parts.join('|');
}

export function trimPersistedClient(client: PersistedClient): PersistedClient {
  let changed = false;

  const queries = client.clientState.queries.map((query) => {
    if (!TRIMMED_INFINITE_KEY_PREFIXES.has(query.queryKey[0])) return query;
    if (!isMultiPageInfiniteData(query.state.data)) return query;

    changed = true;
    return {
      ...query,
      state: {
        ...query.state,
        data: {
          ...query.state.data,
          pages: query.state.data.pages.slice(0, 1),
          pageParams: query.state.data.pageParams.slice(0, 1),
        },
      },
    };
  });

  if (!changed) return client;

  return {
    ...client,
    clientState: {
      ...client.clientState,
      queries,
    },
  };
}

export function cleanupLegacyServerCacheStorage(storageOverride?: Storage | null): boolean {
  const storage = resolveLocalStorage(storageOverride);
  if (!storage) return false;

  let removedAny = false;
  try {
    for (const key of LEGACY_SERVER_CACHE_STORAGE_KEYS) {
      if (storage.getItem(key) !== null) {
        storage.removeItem(key);
        removedAny = true;
      }
    }
  } catch {
    return removedAny;
  }
  return removedAny;
}

export function createIndexedDbPersister(options: IndexedDbPersisterOptions = {}): Persister {
  const dbName = options.dbName ?? QUERY_CACHE_DB_NAME;
  const storeName = QUERY_CACHE_STORE_NAME;
  const key = QUERY_CACHE_KEY;
  const indexedDbFactory = resolveIndexedDb(options.indexedDB);

  let dbPromise: Promise<IDBDatabase | null> | undefined;

  const openDb = (): Promise<IDBDatabase | null> => {
    if (!indexedDbFactory) return Promise.resolve(null);
    if (dbPromise) return dbPromise;
    dbPromise = openIndexedDb(indexedDbFactory, dbName, QUERY_CACHE_DB_VERSION, storeName, () => {
      dbPromise = undefined;
    });
    return dbPromise;
  };

  const canUsePrefetch = options.dbName === undefined && options.indexedDB === undefined;

  const runRead = async (): Promise<PersistedClient | undefined> => {
    const db = await openDb();
    return db ? readIndexedDbValue<PersistedClient>(db, storeName, key) : undefined;
  };

  const runInitialOrLiveRead = async (): Promise<PersistedClient | undefined> => {
    if (canUsePrefetch) {
      const prefetched = consumePrefetchedQueryCache(dbName, storeName, key);
      if (prefetched) {
        try {
          const result = await prefetched;
          if (result.hit) return result.value;
        } catch {
          // Fall back to opening IndexedDB directly.
        }
      }
    }
    return runRead();
  };

  const runWrite = async (action: (store: IDBObjectStore) => IDBRequest): Promise<void> => {
    const db = await openDb();
    if (!db) return;
    await writeIndexedDbRequest(db, storeName, action);
  };

  const scheduler = createCoalescedPersistQueue(
    (client) => runWrite((store) => store.put(client, key)),
    options.deferPersist,
  );

  return {
    persistClient: (client: PersistedClient): Promise<void> => scheduler.persist(client),
    restoreClient: (): Promise<PersistedClient | undefined> =>
      scheduler.read(runInitialOrLiveRead, undefined),
    removeClient: (): Promise<void> =>
      scheduler.remove(() => runWrite((store) => store.delete(key))),
  };
}

interface IndexedDbPersisterOptions {
  dbName?: string;
  indexedDB?: IDBFactory | null;
  deferPersist?: () => Promise<void> | undefined;
}
