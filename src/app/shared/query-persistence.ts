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

function isMultiPageInfiniteData(
  data: unknown,
): data is { pages: unknown[]; pageParams: unknown[] } {
  if (typeof data !== 'object' || data === null) return false;
  const candidate = data as { pages?: unknown; pageParams?: unknown };
  return (
    Array.isArray(candidate.pages) &&
    Array.isArray(candidate.pageParams) &&
    candidate.pages.length > 1
  );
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

function resolveLocalStorage(override?: Storage | null): Storage | null {
  if (override !== undefined) return override;

  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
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

export interface IndexedDbPersisterOptions {
  dbName?: string;
  indexedDB?: IDBFactory | null;
}

export interface QueryCachePrefetchResult {
  hit: boolean;
  value?: PersistedClient;
}

export interface QueryCachePrefetch {
  dbName: string;
  storeName: string;
  key: string;
  promise: Promise<QueryCachePrefetchResult>;
}

interface QueryCachePrefetchGlobal {
  trakifyQueryCachePrefetch?: QueryCachePrefetch | null;
}

function consumePrefetchedQueryCache(
  dbName: string,
  storeName: string,
  key: string,
): Promise<QueryCachePrefetchResult> | undefined {
  const holder = globalThis as QueryCachePrefetchGlobal;
  const prefetch = holder.trakifyQueryCachePrefetch;
  // Write a null tombstone so an async prefetch script arriving after Angular bootstrap
  // sees `'trakifyQueryCachePrefetch' in window` and skips a duplicate IndexedDB read.
  holder.trakifyQueryCachePrefetch = null;
  if (!prefetch) return undefined;
  if (prefetch.dbName !== dbName || prefetch.storeName !== storeName || prefetch.key !== key) {
    return undefined;
  }
  return prefetch.promise;
}

function resolveIndexedDb(override?: IDBFactory | null): IDBFactory | null {
  if (override !== undefined) {
    return override;
  }

  try {
    return globalThis.indexedDB ?? null;
  } catch {
    return null;
  }
}

export function createIndexedDbPersister(options: IndexedDbPersisterOptions = {}): Persister {
  const dbName = options.dbName ?? QUERY_CACHE_DB_NAME;
  const storeName = QUERY_CACHE_STORE_NAME;
  const key = QUERY_CACHE_KEY;
  const indexedDbFactory = resolveIndexedDb(options.indexedDB);

  let dbPromise: Promise<IDBDatabase | null> | undefined;
  let queue: Promise<void> = Promise.resolve();

  const openDb = (): Promise<IDBDatabase | null> => {
    if (!indexedDbFactory) return Promise.resolve(null);
    if (dbPromise) return dbPromise;
    dbPromise = openIndexedDb(indexedDbFactory, dbName, QUERY_CACHE_DB_VERSION, storeName, () => {
      dbPromise = undefined;
    });
    return dbPromise;
  };

  const enqueue = <T>(operation: () => Promise<T>, fallback: T): Promise<T> => {
    const result = queue.then(operation, operation).catch(() => fallback);
    queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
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

  return {
    persistClient: (client: PersistedClient): Promise<void> =>
      enqueue(() => runWrite((store) => store.put(client, key)), undefined),
    restoreClient: (): Promise<PersistedClient | undefined> =>
      enqueue(runInitialOrLiveRead, undefined),
    removeClient: (): Promise<void> =>
      enqueue(() => runWrite((store) => store.delete(key)), undefined),
  };
}
