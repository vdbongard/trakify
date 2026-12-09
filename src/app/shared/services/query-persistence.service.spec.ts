import { inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { dehydrate, provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { type Persister, withPersistQueryClient } from '@tanstack/angular-query-persist-client';
import { deleteIndexedDb } from '@shared/mocks/indexed-db';
import {
  createIndexedDbPersister,
  QUERY_CACHE_BUSTER,
  QUERY_CACHE_DB_NAME,
  shouldDehydrateQuery,
  TIER_2_GC_TIME,
} from '../query-persistence';
import { queryKeys } from '../query-keys';
import { QUERY_PERSISTER, QueryPersistenceService } from './query-persistence.service';

function setupPersistence(persister: Persister): {
  queryClient: QueryClient;
  persistence: QueryPersistenceService;
} {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  TestBed.configureTestingModule({
    providers: [
      { provide: QUERY_PERSISTER, useValue: persister },
      provideTanStackQuery(
        () => queryClient,
        withPersistQueryClient(() => inject(QueryPersistenceService).createPersistOptions()),
      ),
    ],
  });

  return {
    queryClient,
    persistence: TestBed.inject(QueryPersistenceService),
  };
}

describe('QueryPersistenceService', () => {
  let dbName: string;

  beforeEach(() => {
    dbName = `${QUERY_CACHE_DB_NAME}-service-test-${crypto.randomUUID()}`;
  });

  afterEach(async () => {
    await deleteIndexedDb(dbName);
  });

  it('falls back to in-memory caching when IndexedDB is unavailable or fails', async () => {
    const brokenPersister = createIndexedDbPersister({ dbName, indexedDB: null });
    const { queryClient, persistence } = setupPersistence(brokenPersister);
    await persistence.whenRestored();

    expect(persistence.isRestoring()).toBe(false);
    expect(persistence.status()).toBe('restored');

    const data = await queryClient.fetchQuery({
      queryKey: ['inMemoryShow'],
      queryFn: () => Promise.resolve({ id: 42 }),
      meta: { persist: true },
    });

    expect(data).toEqual({ id: 42 });
    expect(queryClient.getQueryData(['inMemoryShow'])).toEqual({ id: 42 });
  });

  it('reports error status and still resolves whenRestored when restoreClient rejects', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const rejectingPersister: Persister = {
      persistClient: vi.fn().mockResolvedValue(undefined),
      restoreClient: vi.fn().mockRejectedValue(new Error('corrupt storage')),
      removeClient: vi.fn().mockResolvedValue(undefined),
    };

    try {
      const { persistence } = setupPersistence(rejectingPersister);
      await persistence.whenRestored();

      expect(persistence.isRestoring()).toBe(false);
      expect(persistence.isRestored()).toBe(true);
      expect(persistence.status()).toBe('error');
      expect(rejectingPersister.removeClient).toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
      consoleWarnSpy.mockRestore();
    }
  });

  it('retains 14-day gcTime for visited Trakt Show and Episode queries while keeping Watchlist S1E1 Episodes in Tier 1', async () => {
    const persister = createIndexedDbPersister({ dbName });
    const sourceClient = new QueryClient();

    await sourceClient.fetchQuery({
      queryKey: queryKeys.show('fresh-show'),
      queryFn: () =>
        Promise.resolve({ title: 'Fresh Show', year: 2024, ids: { trakt: 1, slug: 'fresh-show' } }),
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });
    await sourceClient.fetchQuery({
      queryKey: queryKeys.show('expired-show'),
      queryFn: () =>
        Promise.resolve({
          title: 'Expired Show',
          year: 2020,
          ids: { trakt: 2, slug: 'expired-show' },
        }),
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });
    await sourceClient.fetchQuery({
      queryKey: queryKeys.episode(1, 2, 5),
      queryFn: () => Promise.resolve({ season: 2, number: 5, title: 'Fresh Visited Episode' }),
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });
    await sourceClient.fetchQuery({
      queryKey: queryKeys.episode(2, 1, 3),
      queryFn: () => Promise.resolve({ season: 1, number: 3, title: 'Expired Visited Episode' }),
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });
    await sourceClient.fetchQuery({
      queryKey: queryKeys.episode(20, 1, 1),
      queryFn: () => Promise.resolve({ season: 1, number: 1, title: 'Watchlist Pilot' }),
      staleTime: Infinity,
      gcTime: Infinity,
      meta: { persist: true, tier: 1 },
    });

    const dehydrated = dehydrate(sourceClient, { shouldDehydrateQuery });
    const expiredTimestamp = Date.now() - TIER_2_GC_TIME - 60_000;
    for (const query of dehydrated.queries) {
      if (
        (query.queryKey[0] === 'show' && query.queryKey[1] === 'expired-show') ||
        (query.queryKey[0] === 'episode' && query.queryKey[1] === 2) ||
        (query.queryKey[0] === 'episode' && query.queryKey[1] === 20)
      ) {
        query.state.dataUpdatedAt = expiredTimestamp;
      }
    }

    await persister.persistClient({
      timestamp: Date.now(),
      buster: QUERY_CACHE_BUSTER,
      clientState: dehydrated,
    });

    const { queryClient: restoredClient, persistence } = setupPersistence(persister);
    await persistence.whenRestored();

    const freshShowQuery = restoredClient
      .getQueryCache()
      .find({ queryKey: queryKeys.show('fresh-show') });
    expect(freshShowQuery?.state.data).toMatchObject({ title: 'Fresh Show' });
    expect(freshShowQuery?.gcTime).toBe(TIER_2_GC_TIME);
    expect(freshShowQuery?.state.isInvalidated).toBe(false);

    expect(restoredClient.getQueryData(queryKeys.show('expired-show'))).toBeUndefined();

    const freshEpisodeQuery = restoredClient
      .getQueryCache()
      .find({ queryKey: queryKeys.episode(1, 2, 5) });
    expect(freshEpisodeQuery?.state.data).toMatchObject({ title: 'Fresh Visited Episode' });
    expect(freshEpisodeQuery?.gcTime).toBe(TIER_2_GC_TIME);
    expect(freshEpisodeQuery?.state.isInvalidated).toBe(false);

    expect(restoredClient.getQueryData(queryKeys.episode(2, 1, 3))).toBeUndefined();

    const watchlistPilotQuery = restoredClient
      .getQueryCache()
      .find({ queryKey: queryKeys.episode(20, 1, 1) });
    expect(watchlistPilotQuery?.state.data).toMatchObject({ title: 'Watchlist Pilot' });
    expect(watchlistPilotQuery?.gcTime).toBe(Infinity);
    expect(watchlistPilotQuery?.meta?.['tier']).toBe(1);
    expect(watchlistPilotQuery?.state.isInvalidated).toBe(false);
  });
});
