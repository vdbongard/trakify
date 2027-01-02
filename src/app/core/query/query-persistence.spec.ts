import { dehydrate, QueryClient } from '@tanstack/angular-query';
import type { PersistedClient } from '@tanstack/angular-query-persist-client';
import { deleteIndexedDb } from '@shared/mocks/indexed-db';
import {
  LEGACY_SERVER_CACHE_STORAGE_KEYS,
  QUERY_CACHE_BUSTER,
  QUERY_CACHE_DB_NAME,
  QUERY_CACHE_KEY,
  QUERY_CACHE_STORE_NAME,
} from '@constants';
import {
  cleanupLegacyServerCacheStorage,
  createIndexedDbPersister,
  isTier2Query,
  shouldDehydrateQuery,
  trimPersistedClient,
} from './query-persistence';
import type { QueryCachePrefetch } from './query-persistence.helpers';
import { queryKeys } from './query-keys';
import { LocalStorage } from '@type/Enum';

function makePersistedClient(overrides: Partial<PersistedClient> = {}): PersistedClient {
  return {
    timestamp: Date.now(),
    buster: QUERY_CACHE_BUSTER,
    clientState: {
      mutations: [],
      queries: [],
    },
    ...overrides,
  };
}

function createFakeIndexedDbFactory(hooks?: {
  onPut?: (value: unknown, key: IDBValidKey) => void;
  onDelete?: (key: IDBValidKey) => void;
  onGet?: (key: IDBValidKey) => unknown;
}): {
  factory: IDBFactory;
  putSpy: ReturnType<typeof vi.fn<(value: unknown, key: IDBValidKey) => IDBRequest>>;
  deleteSpy: ReturnType<typeof vi.fn<(key: IDBValidKey) => IDBRequest>>;
} {
  const putSpy = vi.fn<(value: unknown, key: IDBValidKey) => IDBRequest>((value, key) => {
    hooks?.onPut?.(value, key);
    return {} as IDBRequest;
  });
  const deleteSpy = vi.fn<(key: IDBValidKey) => IDBRequest>((key) => {
    hooks?.onDelete?.(key);
    return {} as IDBRequest;
  });
  const fakeDb = {
    transaction: (): IDBTransaction => {
      const transaction = {
        objectStore: () => ({
          put: (value: unknown, key: IDBValidKey): IDBRequest => {
            const request = putSpy(value, key);
            queueMicrotask(() => transaction.oncomplete?.(new Event('complete')));
            return request;
          },
          delete: (key: IDBValidKey): IDBRequest => {
            const request = deleteSpy(key);
            queueMicrotask(() => transaction.oncomplete?.(new Event('complete')));
            return request;
          },
          get: (key: IDBValidKey): IDBRequest => {
            const request = { result: hooks?.onGet?.(key) } as IDBRequest;
            queueMicrotask(() => {
              request.onsuccess?.(new Event('success'));
              transaction.oncomplete?.(new Event('complete'));
            });
            return request;
          },
        }),
      } as unknown as IDBTransaction;
      return transaction;
    },
  } as unknown as IDBDatabase;
  const factory = {
    open: (): IDBOpenDBRequest => {
      const request = { result: fakeDb } as unknown as IDBOpenDBRequest;
      queueMicrotask(() => request.onsuccess?.(new Event('success')));
      return request;
    },
  } as unknown as IDBFactory;

  return { factory, putSpy, deleteSpy };
}

describe('createIndexedDbPersister', () => {
  let dbName: string;

  beforeEach(() => {
    dbName = `${QUERY_CACHE_DB_NAME}-test-${crypto.randomUUID()}`;
  });

  afterEach(async () => {
    await deleteIndexedDb(dbName);
  });

  it('persists, restores, and removes a client snapshot in IndexedDB', async () => {
    const persister = createIndexedDbPersister({ dbName });
    const snapshot = makePersistedClient({ timestamp: 1_700_000_000_000 });

    expect(await persister.restoreClient()).toBeUndefined();

    await persister.persistClient(snapshot);
    expect(await persister.restoreClient()).toEqual(snapshot);

    await persister.removeClient();
    expect(await persister.restoreClient()).toBeUndefined();
  });

  it('serializes persistClient followed by removeClient so removal wins', async () => {
    const persister = createIndexedDbPersister({ dbName });
    const snapshot = makePersistedClient();

    const persistPromise = persister.persistClient(snapshot);
    const removePromise = persister.removeClient();

    await Promise.all([persistPromise, removePromise]);

    expect(await persister.restoreClient()).toBeUndefined();
  });

  it('coalesces rapid persistClient calls into a single write with the latest snapshot', async () => {
    const { factory, putSpy } = createFakeIndexedDbFactory();
    const persister = createIndexedDbPersister({ dbName, indexedDB: factory });
    const first = makePersistedClient({ timestamp: 1 });
    const second = makePersistedClient({ timestamp: 2 });
    const third = makePersistedClient({ timestamp: 3 });

    await Promise.all([
      persister.persistClient(first),
      persister.persistClient(second),
      persister.persistClient(third),
    ]);

    expect(putSpy).toHaveBeenCalledTimes(1);
    expect(putSpy).toHaveBeenCalledWith(third, QUERY_CACHE_KEY);
  });

  it('defers persistClient writes until deferPersist settles and cancels them on removeClient', async () => {
    let releaseDeferral!: () => void;
    let deferred = true;
    const deferral = new Promise<void>((resolve) => {
      releaseDeferral = (): void => {
        deferred = false;
        resolve();
      };
    });

    const { factory, putSpy, deleteSpy } = createFakeIndexedDbFactory();
    const persister = createIndexedDbPersister({
      dbName,
      indexedDB: factory,
      deferPersist: () => (deferred ? deferral : undefined),
    });

    const first = makePersistedClient({ timestamp: 10 });
    const second = makePersistedClient({ timestamp: 20 });
    const writePromise = Promise.all([
      persister.persistClient(first),
      persister.persistClient(second),
    ]);

    await Promise.resolve();
    await Promise.resolve();
    expect(putSpy).not.toHaveBeenCalled();

    releaseDeferral();
    await writePromise;
    expect(putSpy).toHaveBeenCalledTimes(1);
    expect(putSpy).toHaveBeenCalledWith(second, QUERY_CACHE_KEY);

    deferred = true;
    const secondDeferral = new Promise<void>(() => undefined);
    const persisterWithCancel = createIndexedDbPersister({
      dbName,
      indexedDB: factory,
      deferPersist: () => (deferred ? secondDeferral : undefined),
    });

    const pendingWrite = persisterWithCancel.persistClient(first);
    await Promise.resolve();
    await persisterWithCancel.removeClient();
    await pendingWrite;

    expect(putSpy).toHaveBeenCalledTimes(1);
    expect(deleteSpy).toHaveBeenCalledWith(QUERY_CACHE_KEY);
  });

  it('preserves a post-remove persistClient write when queued behind a cancelled write and removeClient', async () => {
    const operations: string[] = [];
    const { factory } = createFakeIndexedDbFactory({
      onPut: (value) => operations.push(`put:${(value as PersistedClient).timestamp}`),
      onDelete: () => operations.push('delete'),
    });
    let deferred = true;
    const persister = createIndexedDbPersister({
      dbName,
      indexedDB: factory,
      deferPersist: () => (deferred ? new Promise<void>(() => undefined) : undefined),
    });

    const first = makePersistedClient({ timestamp: 100 });
    const second = makePersistedClient({ timestamp: 200 });

    const firstWrite = persister.persistClient(first);
    const removal = persister.removeClient();
    deferred = false;
    const secondWrite = persister.persistClient(second);

    await Promise.all([firstWrite, removal, secondWrite]);

    expect(operations).toEqual(['delete', 'put:200']);
  });

  it('flushes a synchronously deferred persistClient immediately when restoreClient is called', async () => {
    let stored: PersistedClient | undefined;
    const { factory, putSpy } = createFakeIndexedDbFactory({
      onPut: (value) => {
        stored = value as PersistedClient;
      },
      onGet: () => stored,
    });
    const persister = createIndexedDbPersister({
      dbName,
      indexedDB: factory,
      deferPersist: () => new Promise<void>(() => undefined),
    });
    const snapshot = makePersistedClient({ timestamp: 300 });

    const writePromise = persister.persistClient(snapshot);
    const restored = await persister.restoreClient();
    await writePromise;

    expect(putSpy).toHaveBeenCalledTimes(1);
    expect(restored).toEqual(snapshot);
  });

  it('flushes a deferred persistClient immediately on pagehide', async () => {
    const { factory, putSpy } = createFakeIndexedDbFactory();
    const persister = createIndexedDbPersister({
      dbName,
      indexedDB: factory,
      deferPersist: () => new Promise<void>(() => undefined),
    });
    const snapshot = makePersistedClient({ timestamp: 400 });

    const writePromise = persister.persistClient(snapshot);
    await Promise.resolve();
    expect(putSpy).not.toHaveBeenCalled();

    globalThis.dispatchEvent(new Event('pagehide'));
    await writePromise;

    expect(putSpy).toHaveBeenCalledTimes(1);
    expect(putSpy).toHaveBeenCalledWith(snapshot, QUERY_CACHE_KEY);
  });

  it('degrades gracefully when IndexedDB is unavailable', async () => {
    const persister = createIndexedDbPersister({ dbName, indexedDB: null });

    await expect(persister.persistClient(makePersistedClient())).resolves.toBeUndefined();
    await expect(persister.restoreClient()).resolves.toBeUndefined();
    await expect(persister.removeClient()).resolves.toBeUndefined();
  });

  it('degrades gracefully when reading globalThis.indexedDB throws SecurityError', async () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      get: (): IDBFactory => {
        throw new DOMException('Storage blocked', 'SecurityError');
      },
    });

    try {
      const persister = createIndexedDbPersister({ dbName });
      await expect(persister.restoreClient()).resolves.toBeUndefined();
      await expect(persister.persistClient(makePersistedClient())).resolves.toBeUndefined();
      await expect(persister.removeClient()).resolves.toBeUndefined();
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(globalThis, 'indexedDB', originalDescriptor);
      }
    }
  });

  it('degrades gracefully when indexedDB.open throws synchronously', async () => {
    const throwingFactory = {
      open: (): IDBOpenDBRequest => {
        throw new DOMException('Access denied', 'SecurityError');
      },
    } as unknown as IDBFactory;

    const persister = createIndexedDbPersister({ dbName, indexedDB: throwingFactory });

    await expect(persister.persistClient(makePersistedClient())).resolves.toBeUndefined();
    await expect(persister.restoreClient()).resolves.toBeUndefined();
    await expect(persister.removeClient()).resolves.toBeUndefined();
  });

  it('degrades gracefully when indexedDB.open fires an error event', async () => {
    const failingFactory = {
      open: (): IDBOpenDBRequest => {
        const request = {} as IDBOpenDBRequest;
        queueMicrotask(() => {
          request.onerror?.(new Event('error'));
        });
        return request;
      },
    } as unknown as IDBFactory;

    const persister = createIndexedDbPersister({ dbName, indexedDB: failingFactory });

    await expect(persister.persistClient(makePersistedClient())).resolves.toBeUndefined();
    await expect(persister.restoreClient()).resolves.toBeUndefined();
    await expect(persister.removeClient()).resolves.toBeUndefined();
  });

  it('closes a late-opened database handle if onblocked already fired', async () => {
    const closeSpy = vi.fn();
    let capturedRequest!: IDBOpenDBRequest;
    const blockedFactory = {
      open: (): IDBOpenDBRequest => {
        capturedRequest = {
          result: { close: closeSpy },
        } as unknown as IDBOpenDBRequest;
        queueMicrotask(() => {
          capturedRequest.onblocked?.(new Event('blocked') as IDBVersionChangeEvent);
        });
        return capturedRequest;
      },
    } as unknown as IDBFactory;

    const persister = createIndexedDbPersister({ dbName, indexedDB: blockedFactory });

    expect(await persister.restoreClient()).toBeUndefined();

    capturedRequest.onsuccess?.(new Event('success'));
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('degrades gracefully when a transaction throws an error', async () => {
    const failingTransactionFactory = {
      open: (): IDBOpenDBRequest => {
        const fakeDb = {
          transaction: (): IDBTransaction => {
            throw new DOMException('Quota exceeded', 'QuotaExceededError');
          },
        } as unknown as IDBDatabase;
        const request = { result: fakeDb } as unknown as IDBOpenDBRequest;
        queueMicrotask(() => {
          request.onsuccess?.(new Event('success'));
        });
        return request;
      },
    } as unknown as IDBFactory;

    const persister = createIndexedDbPersister({
      dbName,
      indexedDB: failingTransactionFactory,
    });

    await expect(persister.persistClient(makePersistedClient())).resolves.toBeUndefined();
    await expect(persister.restoreClient()).resolves.toBeUndefined();
    await expect(persister.removeClient()).resolves.toBeUndefined();
  });

  it('consumes a matching global query cache prefetch on initial restore without opening IndexedDB', async () => {
    const snapshot = makePersistedClient({ timestamp: 1_750_000_000_000 });
    const holder = globalThis as { trakifyQueryCachePrefetch?: QueryCachePrefetch | null };
    const openSpy = vi.spyOn(indexedDB, 'open');

    holder.trakifyQueryCachePrefetch = {
      dbName: QUERY_CACHE_DB_NAME,
      storeName: QUERY_CACHE_STORE_NAME,
      key: QUERY_CACHE_KEY,
      promise: Promise.resolve({ hit: true, value: snapshot }),
    };

    try {
      const persister = createIndexedDbPersister();
      expect(await persister.restoreClient()).toEqual(snapshot);
      expect(holder.trakifyQueryCachePrefetch).toBeNull();
      expect('trakifyQueryCachePrefetch' in holder).toBe(true);
      expect(openSpy).not.toHaveBeenCalled();
    } finally {
      delete holder.trakifyQueryCachePrefetch;
      openSpy.mockRestore();
    }
  });

  it('falls back to live IndexedDB when a global query cache prefetch misses and sets a null tombstone', async () => {
    const holder = globalThis as { trakifyQueryCachePrefetch?: QueryCachePrefetch | null };
    const openSpy = vi.spyOn(indexedDB, 'open');

    holder.trakifyQueryCachePrefetch = {
      dbName: QUERY_CACHE_DB_NAME,
      storeName: QUERY_CACHE_STORE_NAME,
      key: QUERY_CACHE_KEY,
      promise: Promise.resolve({ hit: false }),
    };

    try {
      const persister = createIndexedDbPersister();
      await persister.restoreClient();
      expect(holder.trakifyQueryCachePrefetch).toBeNull();
      expect('trakifyQueryCachePrefetch' in holder).toBe(true);
      expect(openSpy).toHaveBeenCalledTimes(1);
    } finally {
      delete holder.trakifyQueryCachePrefetch;
      openSpy.mockRestore();
      await deleteIndexedDb(QUERY_CACHE_DB_NAME);
    }
  });

  it('sets a null tombstone on initial default restore even when no prefetch ran yet', async () => {
    const holder = globalThis as { trakifyQueryCachePrefetch?: QueryCachePrefetch | null };
    delete holder.trakifyQueryCachePrefetch;

    try {
      const persister = createIndexedDbPersister();
      await persister.restoreClient();
      expect(holder.trakifyQueryCachePrefetch).toBeNull();
      expect('trakifyQueryCachePrefetch' in holder).toBe(true);
    } finally {
      delete holder.trakifyQueryCachePrefetch;
      await deleteIndexedDb(QUERY_CACHE_DB_NAME);
    }
  });
});

describe('shouldDehydrateQuery', () => {
  it('dehydrates only successful queries tagged with meta.persist === true', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    await queryClient.query({
      queryKey: ['persisted'],
      queryFn: () => Promise.resolve('keep-me'),
      meta: { persist: true },
    });

    await queryClient.query({
      queryKey: ['ephemeral-no-meta'],
      queryFn: () => Promise.resolve('drop-me'),
    });

    await queryClient.query({
      queryKey: ['ephemeral-false'],
      queryFn: () => Promise.resolve('drop-me-too'),
      meta: { persist: false },
    });

    await queryClient
      .query({
        queryKey: ['persisted-error'],
        queryFn: () => Promise.reject(new Error('boom')),
        meta: { persist: true },
      })
      .catch(() => undefined);

    const pendingPromise = new Promise<string>(() => undefined);
    void queryClient.query({
      queryKey: ['persisted-pending'],
      queryFn: () => pendingPromise,
      meta: { persist: true },
    });

    const dehydrated = dehydrate(queryClient, { shouldDehydrateQuery });

    expect(dehydrated.queries.map((query) => query.queryKey)).toEqual([['persisted']]);
    expect(dehydrated.queries[0]?.state.data).toBe('keep-me');
  });
});

describe('trimPersistedClient', () => {
  it('trims multi-page history data to page 1 without mutating the original snapshot', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(queryKeys.history(), {
      pages: [[{ id: 1 }, { id: 2 }], [{ id: 3 }], [{ id: 4 }]],
      pageParams: [1, 2, 3],
    });
    const historyQuery = queryClient.getQueryCache().find({ queryKey: queryKeys.history() });
    historyQuery?.setOptions({ ...historyQuery.options, meta: { persist: true } });

    const original = makePersistedClient({
      clientState: dehydrate(queryClient, { shouldDehydrateQuery }),
    });

    const trimmed = trimPersistedClient(original);

    expect(trimmed.clientState.queries[0]?.state.data).toEqual({
      pages: [[{ id: 1 }, { id: 2 }]],
      pageParams: [1],
    });
    expect(original.clientState.queries[0]?.state.data).toEqual({
      pages: [[{ id: 1 }, { id: 2 }], [{ id: 3 }], [{ id: 4 }]],
      pageParams: [1, 2, 3],
    });
    expect(queryClient.getQueryData(queryKeys.history())).toEqual({
      pages: [[{ id: 1 }, { id: 2 }], [{ id: 3 }], [{ id: 4 }]],
      pageParams: [1, 2, 3],
    });
  });

  it('returns the snapshot unchanged when history has only one page', () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(queryKeys.history(), {
      pages: [[{ id: 1 }]],
      pageParams: [1],
    });
    const historyQuery = queryClient.getQueryCache().find({ queryKey: queryKeys.history() });
    historyQuery?.setOptions({ ...historyQuery.options, meta: { persist: true } });

    const original = makePersistedClient({
      clientState: dehydrate(queryClient, { shouldDehydrateQuery }),
    });

    const trimmed = trimPersistedClient(original);

    expect(trimmed).toBe(original);
  });

  it('trims multi-page watchedShows data to page 1 and classifies watchedShows as Tier 2', () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(queryKeys.watchedShows(), {
      pages: [[{ show: { ids: { trakt: 1 } } }], [{ show: { ids: { trakt: 2 } } }]],
      pageParams: [1, 2],
    });
    const watchedQuery = queryClient.getQueryCache().find({ queryKey: queryKeys.watchedShows() });
    watchedQuery?.setOptions({ ...watchedQuery.options, meta: { persist: true } });

    expect(isTier2Query(watchedQuery!)).toBe(true);

    const original = makePersistedClient({
      clientState: dehydrate(queryClient, { shouldDehydrateQuery }),
    });

    const trimmed = trimPersistedClient(original);

    expect(trimmed.clientState.queries[0]?.state.data).toEqual({
      pages: [[{ show: { ids: { trakt: 1 } } }]],
      pageParams: [1],
    });
    expect(queryClient.getQueryData(queryKeys.watchedShows())).toEqual({
      pages: [[{ show: { ids: { trakt: 1 } } }], [{ show: { ids: { trakt: 2 } } }]],
      pageParams: [1, 2],
    });
  });
});

describe('cleanupLegacyServerCacheStorage', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('deletes all legacy server-cache keys while preserving OAuth tokens, config, and favorites', () => {
    for (const key of LEGACY_SERVER_CACHE_STORAGE_KEYS) {
      localStorage.setItem(key, JSON.stringify({ legacy: key }));
    }
    localStorage.setItem('access_token', 'tok-123');
    localStorage.setItem('refresh_token', 'ref-456');
    localStorage.setItem(LocalStorage.CONFIG, JSON.stringify({ language: 'de-DE' }));
    localStorage.setItem(LocalStorage.FAVORITES, JSON.stringify([1, 2]));

    const removed = cleanupLegacyServerCacheStorage(localStorage);

    expect(removed).toBe(true);
    for (const key of LEGACY_SERVER_CACHE_STORAGE_KEYS) {
      expect(localStorage.getItem(key)).toBeNull();
    }
    expect(localStorage.getItem('access_token')).toBe('tok-123');
    expect(localStorage.getItem('refresh_token')).toBe('ref-456');
    expect(localStorage.getItem(LocalStorage.CONFIG)).toBe(JSON.stringify({ language: 'de-DE' }));
    expect(localStorage.getItem(LocalStorage.FAVORITES)).toBe(JSON.stringify([1, 2]));

    expect(cleanupLegacyServerCacheStorage(localStorage)).toBe(false);
  });

  it('degrades gracefully when storage is unavailable', () => {
    expect(cleanupLegacyServerCacheStorage(null)).toBe(false);
  });
});
