import type { PersistedClient } from '@tanstack/angular-query-persist-client';

export interface QueryCachePrefetch {
  dbName: string;
  storeName: string;
  key: string;
  promise: Promise<QueryCachePrefetchResult>;
}

export interface QueryCachePrefetchResult {
  hit: boolean;
  value?: PersistedClient;
}

export interface CoalescedPersistQueue {
  persist: (client: PersistedClient) => Promise<void>;
  read: <T>(operation: () => Promise<T>, fallback: T) => Promise<T>;
  remove: (operation: () => Promise<void>) => Promise<void>;
}

export function createCoalescedPersistQueue(
  writeClient: (client: PersistedClient) => Promise<void>,
  deferPersist?: () => Promise<void> | undefined,
): CoalescedPersistQueue {
  let queue: Promise<void> = Promise.resolve();
  let activeBatch: PersistBatch | undefined;

  const enqueue = <T>(operation: () => Promise<T>, fallback: T): Promise<T> => {
    const result = queue.then(operation, operation).catch(() => fallback);
    queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };

  const waitForBatchDeferral = async (batch: PersistBatch): Promise<void> => {
    while (!batch.cancelled && !batch.forceFlush) {
      const deferral = deferPersist?.();
      if (!deferral) return;
      const cancelled = await awaitDeferralOrFlush(deferral, (cancel) => {
        batch.cancelDeferral = cancel;
      });
      batch.cancelDeferral = undefined;
      if (cancelled) return;
    }
  };

  const flushBatch = async (batch: PersistBatch): Promise<void> => {
    await waitForBatchDeferral(batch);
    if (activeBatch === batch) {
      activeBatch = undefined;
    }
    if (batch.cancelled) return;
    await writeClient(batch.client);
  };

  return {
    persist: (client: PersistedClient): Promise<void> => {
      if (activeBatch) {
        activeBatch.client = client;
        return activeBatch.promise;
      }
      const batch: PersistBatch = {
        client,
        cancelled: false,
        forceFlush: false,
        promise: Promise.resolve(),
      };
      activeBatch = batch;
      batch.promise = enqueue(() => flushBatch(batch), undefined);
      return batch.promise;
    },
    read: <T>(operation: () => Promise<T>, fallback: T): Promise<T> => {
      if (activeBatch) {
        activeBatch.forceFlush = true;
        activeBatch.cancelDeferral?.();
      }
      return enqueue(operation, fallback);
    },
    remove: (operation: () => Promise<void>): Promise<void> => {
      if (activeBatch) {
        activeBatch.cancelled = true;
        activeBatch.cancelDeferral?.();
        activeBatch = undefined;
      }
      return enqueue(operation, undefined);
    },
  };
}

export function consumePrefetchedQueryCache(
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

export function isMultiPageInfiniteData(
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

export function resolveLocalStorage(override?: Storage | null): Storage | null {
  if (override !== undefined) return override;

  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function resolveIndexedDb(override?: IDBFactory | null): IDBFactory | null {
  if (override !== undefined) return override;

  try {
    return globalThis.indexedDB ?? null;
  } catch {
    return null;
  }
}

interface PersistBatch {
  client: PersistedClient;
  cancelled: boolean;
  forceFlush: boolean;
  cancelDeferral?: () => void;
  promise: Promise<void>;
}

interface QueryCachePrefetchGlobal {
  trakifyQueryCachePrefetch?: QueryCachePrefetch | null;
}

function awaitDeferralOrFlush(
  deferral: Promise<void>,
  registerCancel: (cancel: () => void) => void,
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (cancelled: boolean): void => {
      if (settled) return;
      settled = true;
      globalThis.removeEventListener?.('pagehide', onFlush);
      globalThis.document?.removeEventListener?.('visibilitychange', onVisibilityChange);
      resolve(cancelled);
    };
    const onFlush = (): void => finish(true);
    const onVisibilityChange = (): void => {
      if (globalThis.document?.visibilityState === 'hidden') finish(true);
    };

    registerCancel(onFlush);
    globalThis.addEventListener?.('pagehide', onFlush, { once: true });
    globalThis.document?.addEventListener?.('visibilitychange', onVisibilityChange);
    void deferral.then(
      () => finish(false),
      () => finish(false),
    );
  });
}
