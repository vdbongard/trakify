import { signal } from '@angular/core';
import type { SyncDataService } from '@services/sync-data.service';
import type {
  ParamsObjectWithDefault,
  ReturnValueArray,
  ReturnValueMap,
  ReturnValueObject,
  ReturnValueObjects,
  ReturnValueObjectWithDefault,
  ReturnValuesArrays,
  SyncOptions,
} from '@type/Sync';

export type SyncDataServiceContract = Omit<SyncDataService, 'localStorageService' | 'http'>;

export function createMockSyncDataService(): SyncDataServiceContract {
  let batchDepth = 0;
  const stagedSignals = new Set<object>();
  const batchedFlushes = new Map<object, () => void>();

  const flushSignal = (s: object, publish: () => void): void => {
    if (mock.isBatching()) {
      if (stagedSignals.has(s) && !batchedFlushes.has(s)) {
        batchedFlushes.set(s, (): void => flushSignal(s, publish));
      }
      return;
    }
    publish();
    stagedSignals.delete(s);
  };

  const createArraySync = <T>(): ReturnValueArray<T> => {
    const s = signal<T[]>([]);
    return {
      s,
      sync: (): Promise<void> => Promise.resolve(),
      flush: (): void => flushSignal(s, (): void => s.set([...s()])),
    };
  };

  const mock: SyncDataServiceContract = {
    beginBatch: (): void => {
      batchDepth++;
    },
    isBatching: (): boolean => batchDepth > 0,
    shouldDefer: (options?: SyncOptions): boolean =>
      options?.deferPublish === true || mock.isBatching(),
    markStaged: (s: object): void => {
      stagedSignals.add(s);
    },
    endBatch: (): void => {
      if (batchDepth === 0) return;
      batchDepth--;
      if (batchDepth > 0) return;
      const flushes = [...batchedFlushes.values()];
      batchedFlushes.clear();
      stagedSignals.clear();
      for (const flush of flushes) flush();
    },
    syncArray: createArraySync,
    syncObject: <T>(): ReturnValueObject<T> => {
      const s = signal<T | undefined>(undefined);
      return {
        s,
        sync: (): Promise<void> => Promise.resolve(),
        flush: (): void =>
          flushSignal(s, (): void => {
            const current = s();
            if (current !== undefined) {
              s.set({ ...current });
            }
          }),
      };
    },
    syncObjectWithDefault: <T extends Record<string, unknown>>(
      params: ParamsObjectWithDefault<T>,
    ): ReturnValueObjectWithDefault<T> => {
      const s = signal<T>({ ...params.default });
      return {
        s,
        sync: (): Promise<void> => Promise.resolve(),
        flush: (): void => flushSignal(s, (): void => s.set({ ...s() })),
      };
    },
    syncObjects: <T>(): ReturnValueObjects<T> => {
      const s = signal<Record<string, T | undefined>>({});
      return {
        s,
        syncIds: (): Promise<void> => Promise.resolve(),
        fetchIds: (): Promise<T | undefined> => Promise.resolve(undefined),
        evictWhere: (): void => undefined,
        flush: (): void => flushSignal(s, (): void => s.set({ ...s() })),
      };
    },
    syncArrays: <T>(): ReturnValuesArrays<T> => {
      const s = signal<Record<string, T[] | undefined>>({});
      return {
        s,
        syncIds: (): Promise<void> => Promise.resolve(),
        fetchIds: (): Promise<T[] | undefined> => Promise.resolve(undefined),
        evictWhere: (): void => undefined,
        flush: (): void => flushSignal(s, (): void => s.set({ ...s() })),
      };
    },
    syncPagedRecord: <T>(): ReturnValueMap<T> => {
      const s = signal<Record<string, T | undefined>>({});
      return {
        s,
        sync: (): Promise<void> => Promise.resolve(),
        flush: (): void => flushSignal(s, (): void => s.set({ ...s() })),
      };
    },
    syncArrayPaged: createArraySync,
  };

  return mock;
}
