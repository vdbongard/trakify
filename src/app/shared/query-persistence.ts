import { InjectionToken } from '@angular/core';
import type { Query } from '@tanstack/angular-query';
import type { PersistedClient, Persister } from '@tanstack/angular-query-persist-client';
import { queryKeys } from './query-keys';

export type QueryRestorationStatus = 'restoring' | 'restored' | 'error';

export const QUERY_PERSISTER = new InjectionToken<Persister>('QUERY_PERSISTER');

export const QUERY_CACHE_DB_NAME = 'trakify-query-cache';
export const QUERY_CACHE_DB_VERSION = 1;
export const QUERY_CACHE_STORE_NAME = 'cache';
export const QUERY_CACHE_KEY = 'queryClient';
export const QUERY_CACHE_BUSTER = 'v1';
export const TIER_2_GC_TIME = 14 * 24 * 60 * 60 * 1000;

export const TIER_1_QUERY_DEFAULTS = {
  staleTime: Infinity,
  gcTime: Infinity,
  refetchOnWindowFocus: false,
  meta: { persist: true as const },
};

export const TIER_2_QUERY_DEFAULTS = {
  staleTime: Infinity,
  gcTime: TIER_2_GC_TIME,
  refetchOnWindowFocus: false,
  meta: { persist: true as const },
};

export const LEGACY_SERVER_CACHE_STORAGE_KEYS: readonly string[] = [
  'lastActivity',
  'showsWatched',
  'showsTranslations',
  'showsProgress',
  'showsProgressOverview',
  'showHidden',
  'showsEpisodes',
  'showsEpisodesTranslations',
  'tmdbShows',
  'tmdbSeasons',
  'tmdbEpisodes',
  'watchlist',
  'lists',
  'listItems',
  'syncStoreVersion',
];

export type PersistenceTier = 1 | 2;

const HISTORY_KEY_PREFIX = queryKeys.history()[0];

const TIER_2_KEY_PREFIXES = new Set<unknown>([
  queryKeys.tmdbShows()[0],
  queryKeys.tmdbSeasons()[0],
  queryKeys.tmdbEpisodes()[0],
  queryKeys.shows()[0],
  queryKeys.episodeDetails()[0],
  queryKeys.showProgresses()[0],
]);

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
    if (query.queryKey[0] !== HISTORY_KEY_PREFIX) return query;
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
  const idbFactory = resolveIndexedDb(options.indexedDB);

  let dbPromise: Promise<IDBDatabase | null> | undefined;
  let queue: Promise<void> = Promise.resolve();

  const openDb = (): Promise<IDBDatabase | null> => {
    if (!idbFactory) {
      return Promise.resolve(null);
    }

    if (dbPromise) {
      return dbPromise;
    }

    dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      let settled = false;
      let request: IDBOpenDBRequest;
      try {
        request = idbFactory.open(dbName, QUERY_CACHE_DB_VERSION);
      } catch {
        dbPromise = undefined;
        resolve(null);
        return;
      }

      request.onupgradeneeded = (): void => {
        const db = request.result;
        if (!db.objectStoreNames.contains(storeName)) {
          db.createObjectStore(storeName);
        }
      };

      request.onsuccess = (): void => {
        const db = request.result;
        if (settled) {
          db.close();
          return;
        }
        settled = true;
        db.onversionchange = (): void => {
          db.close();
          dbPromise = undefined;
        };
        db.onclose = (): void => {
          dbPromise = undefined;
        };
        resolve(db);
      };

      request.onerror = (): void => {
        if (settled) return;
        settled = true;
        dbPromise = undefined;
        resolve(null);
      };

      request.onblocked = (): void => {
        if (settled) return;
        settled = true;
        dbPromise = undefined;
        resolve(null);
      };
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

  const runRead = async (): Promise<PersistedClient | undefined> => {
    const db = await openDb();
    if (!db) {
      return undefined;
    }

    return new Promise<PersistedClient | undefined>((resolve) => {
      try {
        const transaction = db.transaction(storeName, 'readonly');
        const store = transaction.objectStore(storeName);
        const request = store.get(key);
        let value: PersistedClient | undefined;

        request.onsuccess = (): void => {
          value = request.result as PersistedClient | undefined;
        };
        request.onerror = (): void => resolve(undefined);
        transaction.oncomplete = (): void => resolve(value);
        transaction.onerror = (): void => resolve(undefined);
        transaction.onabort = (): void => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  };

  const runWrite = async (action: (store: IDBObjectStore) => IDBRequest): Promise<void> => {
    const db = await openDb();
    if (!db) {
      return;
    }

    return new Promise<void>((resolve) => {
      try {
        const transaction = db.transaction(storeName, 'readwrite');
        const store = transaction.objectStore(storeName);
        const request = action(store);

        request.onerror = (): void => resolve();
        transaction.oncomplete = (): void => resolve();
        transaction.onerror = (): void => resolve();
        transaction.onabort = (): void => resolve();
      } catch {
        resolve();
      }
    });
  };

  return {
    persistClient: (client: PersistedClient): Promise<void> =>
      enqueue(() => runWrite((store) => store.put(client, key)), undefined),
    restoreClient: (): Promise<PersistedClient | undefined> => enqueue(runRead, undefined),
    removeClient: (): Promise<void> =>
      enqueue(() => runWrite((store) => store.delete(key)), undefined),
  };
}
