import { inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { dehydrate, provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import {
  type PersistedClient,
  type Persister,
  withPersistQueryClient,
} from '@tanstack/angular-query-persist-client';
import { deleteIndexedDb } from '@shared/mocks/indexed-db';
import {
  QUERY_CACHE_BUSTER,
  QUERY_CACHE_DB_NAME,
  TIER_2_GC_TIME,
  TMDB_COLD_START_REVALIDATE_DELAY_MS,
} from '@constants';
import {
  createIndexedDbPersister,
  QUERY_PERSISTER,
  shouldDehydrateQuery,
} from '../query-persistence';
import { queryKeys } from '../query-keys';
import { QueryPersistenceService } from './query-persistence.service';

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

  it('resolves immediately when withPersistQueryClient is not registered', async () => {
    TestBed.configureTestingModule({
      providers: [provideTanStackQuery(() => new QueryClient())],
    });

    const persistence = TestBed.inject(QueryPersistenceService);

    expect(persistence.isRestoring()).toBe(false);
    expect(persistence.isRestored()).toBe(true);
    expect(persistence.status()).toBe('restored');
    await expect(persistence.whenRestored()).resolves.toBeUndefined();
  });

  it('hydrates non-blockingly and exposes restoring status until settled', async () => {
    const sourceClient = new QueryClient();
    await sourceClient.query({
      queryKey: ['showsWatched'],
      queryFn: () => Promise.resolve([{ id: 1 }]),
      meta: { persist: true },
    });
    const snapshot: PersistedClient = {
      timestamp: Date.now(),
      buster: QUERY_CACHE_BUSTER,
      clientState: dehydrate(sourceClient, { shouldDehydrateQuery }),
    };

    let resolveRestore!: (value: PersistedClient | undefined) => void;
    const deferredPersister: Persister = {
      persistClient: vi.fn().mockResolvedValue(undefined),
      restoreClient: (): Promise<PersistedClient | undefined> =>
        new Promise((resolve) => {
          resolveRestore = resolve;
        }),
      removeClient: vi.fn().mockResolvedValue(undefined),
    };

    const { queryClient, persistence } = setupPersistence(deferredPersister);

    expect(persistence.isRestoring()).toBe(true);
    expect(persistence.isRestored()).toBe(false);
    expect(persistence.status()).toBe('restoring');
    expect(queryClient.getQueryData(['showsWatched'])).toBeUndefined();

    let settled = false;
    const restoredPromise = persistence.whenRestored().then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    resolveRestore(snapshot);
    await restoredPromise;

    expect(persistence.isRestoring()).toBe(false);
    expect(persistence.isRestored()).toBe(true);
    expect(persistence.status()).toBe('restored');
    expect(queryClient.getQueryData(['showsWatched'])).toEqual([{ id: 1 }]);
  });

  it('persists only successful queries with meta.persist === true and restores them on reboot', async () => {
    const firstPersister = createIndexedDbPersister({ dbName });
    const { queryClient: firstClient, persistence: firstPersistence } =
      setupPersistence(firstPersister);
    await firstPersistence.whenRestored();

    await firstClient.query({
      queryKey: ['persistedShow'],
      queryFn: () => Promise.resolve({ title: 'Breaking Bad' }),
      meta: { persist: true },
    });
    await firstClient.query({
      queryKey: ['ephemeralSearch'],
      queryFn: () => Promise.resolve(['search-result']),
    });
    await firstClient
      .query({
        queryKey: ['failedPersisted'],
        queryFn: () => Promise.reject(new Error('network error')),
        meta: { persist: true },
      })
      .catch(() => undefined);

    const saved = await firstPersister.restoreClient();
    expect(saved?.buster).toBe(QUERY_CACHE_BUSTER);
    expect(saved?.clientState.queries.map((query) => query.queryKey)).toEqual([['persistedShow']]);

    TestBed.resetTestingModule();

    const secondPersister = createIndexedDbPersister({ dbName });
    const { queryClient: secondClient, persistence: secondPersistence } =
      setupPersistence(secondPersister);
    await secondPersistence.whenRestored();

    expect(secondClient.getQueryData(['persistedShow'])).toEqual({ title: 'Breaking Bad' });
    expect(secondClient.getQueryData(['ephemeralSearch'])).toBeUndefined();
    expect(secondClient.getQueryData(['failedPersisted'])).toBeUndefined();
  });

  it('restores snapshots regardless of age and keeps hydrated queries from premature 5-minute GC', async () => {
    const persister = createIndexedDbPersister({ dbName });
    const sourceClient = new QueryClient();
    await sourceClient.query({
      queryKey: ['showsWatched'],
      queryFn: () => Promise.resolve(['ancient-show']),
      meta: { persist: true },
    });

    const twoYearsAgo = Date.now() - 2 * 365 * 24 * 60 * 60 * 1000;
    await persister.persistClient({
      timestamp: twoYearsAgo,
      buster: QUERY_CACHE_BUSTER,
      clientState: dehydrate(sourceClient, { shouldDehydrateQuery }),
    });

    const { queryClient: restoredClient, persistence } = setupPersistence(persister);
    await persistence.whenRestored();

    expect(restoredClient.getQueryData(['showsWatched'])).toEqual(['ancient-show']);
    expect(restoredClient.getQueryCache().find({ queryKey: ['showsWatched'] })?.gcTime).toBe(
      Infinity,
    );
  });

  it('invalidates and discards persisted cache when buster does not match', async () => {
    const persister = createIndexedDbPersister({ dbName });
    const sourceClient = new QueryClient();
    await sourceClient.query({
      queryKey: ['showsWatched'],
      queryFn: () => Promise.resolve(['stale-format-show']),
      meta: { persist: true },
    });

    await persister.persistClient({
      timestamp: Date.now(),
      buster: 'outdated-buster',
      clientState: dehydrate(sourceClient, { shouldDehydrateQuery }),
    });

    const { queryClient: restoredClient, persistence } = setupPersistence(persister);
    await persistence.whenRestored();

    expect(restoredClient.getQueryData(['showsWatched'])).toBeUndefined();
    expect(await persister.restoreClient()).toBeUndefined();
  });

  it('falls back to in-memory caching when IndexedDB is unavailable or fails', async () => {
    const brokenPersister = createIndexedDbPersister({ dbName, indexedDB: null });
    const { queryClient, persistence } = setupPersistence(brokenPersister);
    await persistence.whenRestored();

    expect(persistence.isRestoring()).toBe(false);
    expect(persistence.status()).toBe('restored');

    const data = await queryClient.query({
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

  it('clears QueryClient and removes persisted IndexedDB state via clearCache', async () => {
    const persister = createIndexedDbPersister({ dbName });
    const { queryClient, persistence } = setupPersistence(persister);
    await persistence.whenRestored();

    await queryClient.query({
      queryKey: ['showsWatched'],
      queryFn: () => Promise.resolve(['show-a']),
      meta: { persist: true },
    });
    expect(await persister.restoreClient()).toBeDefined();

    await persistence.clearCache();

    expect(queryClient.getQueryData(['showsWatched'])).toBeUndefined();
    expect(await persister.restoreClient()).toBeUndefined();
  });

  it('waits for in-flight restoration before clearCache wipes QueryClient and IndexedDB', async () => {
    const sourceClient = new QueryClient();
    await sourceClient.query({
      queryKey: ['showsWatched'],
      queryFn: () => Promise.resolve(['leaked-show']),
      meta: { persist: true },
    });
    const snapshot: PersistedClient = {
      timestamp: Date.now(),
      buster: QUERY_CACHE_BUSTER,
      clientState: dehydrate(sourceClient, { shouldDehydrateQuery }),
    };

    let stored: PersistedClient | undefined = snapshot;
    let resolveRestore!: (value: PersistedClient | undefined) => void;
    const racingPersister: Persister = {
      persistClient: (client: PersistedClient): void => {
        stored = client;
      },
      restoreClient: (): Promise<PersistedClient | undefined> =>
        new Promise((resolve) => {
          resolveRestore = resolve;
        }),
      removeClient: (): void => {
        stored = undefined;
      },
    };

    const { queryClient, persistence } = setupPersistence(racingPersister);
    const clearPromise = persistence.clearCache();

    resolveRestore(snapshot);
    await clearPromise;

    expect(queryClient.getQueryData(['showsWatched'])).toBeUndefined();
    expect(stored).toBeUndefined();
  });

  it('defers cold-start invalidation of restored tmdbShow and tmdbShowDetail queries until idle while keeping tmdbSeason and tmdbEpisode fresh', async () => {
    const firstPersister = createIndexedDbPersister({ dbName });
    const { queryClient: firstClient, persistence: firstPersistence } =
      setupPersistence(firstPersister);
    await firstPersistence.whenRestored();

    await firstClient.query({
      queryKey: queryKeys.tmdbShow(1399, 'en-US'),
      queryFn: () => Promise.resolve({ id: 1399, poster_path: '/old-poster.jpg' }),
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });
    await firstClient.query({
      queryKey: queryKeys.tmdbShowDetail(1399, 'en-US'),
      queryFn: () => Promise.resolve({ videos: { results: [] } }),
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });
    await firstClient.query({
      queryKey: queryKeys.tmdbSeason(1399, 1),
      queryFn: () =>
        Promise.resolve({
          id: 10,
          name: 'Season 1',
          poster_path: '/season-1.jpg',
          episodes: [{ episode_number: 1, still_path: '/still.jpg' }],
        }),
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });
    await firstClient.query({
      queryKey: queryKeys.tmdbSeason(1399, 2),
      queryFn: () =>
        Promise.resolve({
          id: 11,
          name: 'Season 2',
          poster_path: '/season-2.jpg',
          episodes: [{ episode_number: 1, still_path: null }],
        }),
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });
    await firstClient.query({
      queryKey: queryKeys.tmdbEpisode(1399, 1, 1),
      queryFn: () => Promise.resolve({ id: 20, name: 'Pilot', still_path: '/still.jpg' }),
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });
    await firstClient.query({
      queryKey: queryKeys.tmdbEpisode(1399, 1, 2),
      queryFn: () => Promise.resolve({ id: 21, name: 'Missing Still', still_path: null }),
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });

    expect((await firstPersister.restoreClient())?.clientState.queries).toHaveLength(6);

    TestBed.resetTestingModule();

    const scheduledCallbacks: (() => void)[] = [];
    const originalSetTimeout = globalThis.setTimeout.bind(globalThis);
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
      callback: TimerHandler,
      delay?: number,
      ...args: unknown[]
    ) => {
      if (delay === TMDB_COLD_START_REVALIDATE_DELAY_MS && typeof callback === 'function') {
        scheduledCallbacks.push(callback as () => void);
        return 1 as unknown as ReturnType<typeof setTimeout>;
      }
      return originalSetTimeout(callback, delay, ...args);
    }) as typeof setTimeout);
    const requestIdleCallbackSpy =
      typeof globalThis.requestIdleCallback === 'function'
        ? vi.spyOn(globalThis, 'requestIdleCallback').mockImplementation((callback) => {
            callback({
              didTimeout: false,
              timeRemaining: () => 50,
            });
            return 1;
          })
        : undefined;

    try {
      const secondPersister = createIndexedDbPersister({ dbName });
      const { queryClient: secondClient, persistence: secondPersistence } =
        setupPersistence(secondPersister);
      await secondPersistence.whenRestored();

      const restoredShowQuery = secondClient
        .getQueryCache()
        .find({ queryKey: queryKeys.tmdbShow(1399, 'en-US') });
      const restoredShowDetailQuery = secondClient
        .getQueryCache()
        .find({ queryKey: queryKeys.tmdbShowDetail(1399, 'en-US') });
      const restoredSeasonQuery = secondClient
        .getQueryCache()
        .find({ queryKey: queryKeys.tmdbSeason(1399, 1) });
      const restoredMissingStillSeasonQuery = secondClient
        .getQueryCache()
        .find({ queryKey: queryKeys.tmdbSeason(1399, 2) });
      const restoredEpisodeQuery = secondClient
        .getQueryCache()
        .find({ queryKey: queryKeys.tmdbEpisode(1399, 1, 1) });
      const restoredMissingStillEpisodeQuery = secondClient
        .getQueryCache()
        .find({ queryKey: queryKeys.tmdbEpisode(1399, 1, 2) });

      expect(restoredShowQuery?.state.data).toEqual({ id: 1399, poster_path: '/old-poster.jpg' });
      expect(restoredShowQuery?.state.isInvalidated).toBe(false);
      expect(restoredShowDetailQuery?.state.data).toEqual({ videos: { results: [] } });
      expect(restoredShowDetailQuery?.state.isInvalidated).toBe(false);
      expect(scheduledCallbacks).toHaveLength(1);

      await secondClient.query({
        queryKey: queryKeys.tmdbShow(9999, 'en-US'),
        queryFn: () => Promise.resolve({ id: 9999, poster_path: '/session-poster.jpg' }),
        staleTime: Infinity,
        gcTime: TIER_2_GC_TIME,
        meta: { persist: true },
      });

      scheduledCallbacks[0]();

      const sessionFetchedShowQuery = secondClient
        .getQueryCache()
        .find({ queryKey: queryKeys.tmdbShow(9999, 'en-US') });
      expect(sessionFetchedShowQuery?.state.isInvalidated).toBe(false);
      expect(restoredShowQuery?.state.isInvalidated).toBe(true);
      expect(restoredShowDetailQuery?.state.isInvalidated).toBe(true);
      expect(restoredSeasonQuery?.state.isInvalidated).toBe(false);
      expect(restoredMissingStillSeasonQuery?.state.isInvalidated).toBe(true);
      expect(restoredEpisodeQuery?.state.isInvalidated).toBe(false);
      expect(restoredMissingStillEpisodeQuery?.state.isInvalidated).toBe(true);

      const fetchShow = vi.fn().mockResolvedValue({ id: 1399, poster_path: '/new-poster.jpg' });
      const revalidated = await secondClient.query({
        queryKey: queryKeys.tmdbShow(1399, 'en-US'),
        queryFn: fetchShow,
        staleTime: Infinity,
        gcTime: TIER_2_GC_TIME,
        meta: { persist: true },
      });

      expect(fetchShow).toHaveBeenCalledTimes(1);
      expect(revalidated).toEqual({ id: 1399, poster_path: '/new-poster.jpg' });
      expect(restoredShowQuery?.state.isInvalidated).toBe(false);

      const cachedInSession = await secondClient.query({
        queryKey: queryKeys.tmdbShow(1399, 'en-US'),
        queryFn: fetchShow,
        staleTime: Infinity,
        gcTime: TIER_2_GC_TIME,
        meta: { persist: true },
      });

      expect(fetchShow).toHaveBeenCalledTimes(1);
      expect(cachedInSession).toEqual({ id: 1399, poster_path: '/new-poster.jpg' });
    } finally {
      setTimeoutSpy.mockRestore();
      requestIdleCallbackSpy?.mockRestore();
    }
  });

  it('retains 14-day gcTime for restored Tier 2 TMDB queries and evicts entries older than 14 days while keeping old Tier 1 entries', async () => {
    const persister = createIndexedDbPersister({ dbName });
    const sourceClient = new QueryClient();

    await sourceClient.query({
      queryKey: ['showsWatched'],
      queryFn: () => Promise.resolve(['tier-1-show']),
      meta: { persist: true },
    });
    await sourceClient.query({
      queryKey: queryKeys.showTranslation(101, 'de-DE'),
      queryFn: () => Promise.resolve({ title: 'Lokalisierter Titel' }),
      staleTime: Infinity,
      gcTime: Infinity,
      meta: { persist: true },
    });
    await sourceClient.query({
      queryKey: queryKeys.episodeTranslation(101, 1, 2, 'de-DE'),
      queryFn: () => Promise.resolve({ title: 'Lokalisierte Folge' }),
      staleTime: Infinity,
      gcTime: Infinity,
      meta: { persist: true },
    });
    await sourceClient.query({
      queryKey: queryKeys.watchlist(),
      queryFn: () => Promise.resolve([{ id: 1 }]),
      staleTime: Infinity,
      gcTime: Infinity,
      meta: { persist: true },
    });
    await sourceClient.query({
      queryKey: queryKeys.lists(),
      queryFn: () => Promise.resolve([{ ids: { trakt: 11, slug: 'favorites' } }]),
      staleTime: Infinity,
      gcTime: Infinity,
      meta: { persist: true },
    });
    await sourceClient.query({
      queryKey: queryKeys.listItems(11),
      queryFn: () => Promise.resolve([{ id: 2 }]),
      staleTime: Infinity,
      gcTime: Infinity,
      meta: { persist: true },
    });
    await sourceClient.query({
      queryKey: queryKeys.tmdbShowDetail(1399, 'en-US'),
      queryFn: () => Promise.resolve({ videos: { results: [] } }),
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });
    await sourceClient.query({
      queryKey: queryKeys.tmdbShowDetail(1438, 'en-US'),
      queryFn: () => Promise.resolve({ videos: { results: [] } }),
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });
    await sourceClient.query({
      queryKey: queryKeys.tmdbSeason(1399, 1),
      queryFn: () => Promise.resolve({ id: 1, name: 'Fresh Season', episodes: [] }),
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });
    await sourceClient.query({
      queryKey: queryKeys.tmdbEpisode(1399, 1, 1),
      queryFn: () => Promise.resolve({ id: 2, name: 'Expired Episode', still_path: '/old.jpg' }),
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });

    const dehydrated = dehydrate(sourceClient, { shouldDehydrateQuery });
    const expiredTimestamp = Date.now() - TIER_2_GC_TIME - 60_000;
    for (const query of dehydrated.queries) {
      if (
        query.queryKey[0] === 'showsWatched' ||
        query.queryKey[0] === 'showTranslation' ||
        query.queryKey[0] === 'episodeTranslation' ||
        query.queryKey[0] === 'watchlist' ||
        query.queryKey[0] === 'lists' ||
        query.queryKey[0] === 'listItems' ||
        (query.queryKey[0] === 'tmdbShowDetail' && query.queryKey[1] === 1438) ||
        query.queryKey[0] === 'tmdbEpisode'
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

    expect(restoredClient.getQueryData(['showsWatched'])).toEqual(['tier-1-show']);
    expect(restoredClient.getQueryCache().find({ queryKey: ['showsWatched'] })?.gcTime).toBe(
      Infinity,
    );
    expect(restoredClient.getQueryData(queryKeys.showTranslation(101, 'de-DE'))).toEqual({
      title: 'Lokalisierter Titel',
    });
    expect(
      restoredClient.getQueryCache().find({ queryKey: queryKeys.showTranslation(101, 'de-DE') })
        ?.gcTime,
    ).toBe(Infinity);
    expect(restoredClient.getQueryData(queryKeys.episodeTranslation(101, 1, 2, 'de-DE'))).toEqual({
      title: 'Lokalisierte Folge',
    });
    expect(
      restoredClient
        .getQueryCache()
        .find({ queryKey: queryKeys.episodeTranslation(101, 1, 2, 'de-DE') })?.gcTime,
    ).toBe(Infinity);
    expect(restoredClient.getQueryData(queryKeys.watchlist())).toEqual([{ id: 1 }]);
    expect(restoredClient.getQueryCache().find({ queryKey: queryKeys.watchlist() })?.gcTime).toBe(
      Infinity,
    );
    expect(restoredClient.getQueryData(queryKeys.lists())).toEqual([
      { ids: { trakt: 11, slug: 'favorites' } },
    ]);
    expect(restoredClient.getQueryCache().find({ queryKey: queryKeys.lists() })?.gcTime).toBe(
      Infinity,
    );
    expect(restoredClient.getQueryData(queryKeys.listItems(11))).toEqual([{ id: 2 }]);
    expect(restoredClient.getQueryCache().find({ queryKey: queryKeys.listItems(11) })?.gcTime).toBe(
      Infinity,
    );
    expect(restoredClient.getQueryData(queryKeys.tmdbShowDetail(1399, 'en-US'))).toEqual({
      videos: { results: [] },
    });
    expect(
      restoredClient.getQueryCache().find({ queryKey: queryKeys.tmdbShowDetail(1399, 'en-US') })
        ?.gcTime,
    ).toBe(TIER_2_GC_TIME);
    expect(restoredClient.getQueryData(queryKeys.tmdbShowDetail(1438, 'en-US'))).toBeUndefined();
    expect(restoredClient.getQueryData(queryKeys.tmdbSeason(1399, 1))).toEqual({
      id: 1,
      name: 'Fresh Season',
      episodes: [],
    });
    expect(
      restoredClient.getQueryCache().find({ queryKey: queryKeys.tmdbSeason(1399, 1) })?.gcTime,
    ).toBe(TIER_2_GC_TIME);
    expect(restoredClient.getQueryData(queryKeys.tmdbEpisode(1399, 1, 1))).toBeUndefined();
  });

  it('retains 14-day gcTime for visited Trakt Show and Episode queries while keeping Watchlist S1E1 Episodes in Tier 1', async () => {
    const persister = createIndexedDbPersister({ dbName });
    const sourceClient = new QueryClient();

    await sourceClient.query({
      queryKey: queryKeys.show('fresh-show'),
      queryFn: () =>
        Promise.resolve({ title: 'Fresh Show', year: 2024, ids: { trakt: 1, slug: 'fresh-show' } }),
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });
    await sourceClient.query({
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
    await sourceClient.query({
      queryKey: queryKeys.episode(1, 2, 5),
      queryFn: () => Promise.resolve({ season: 2, number: 5, title: 'Fresh Visited Episode' }),
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });
    await sourceClient.query({
      queryKey: queryKeys.episode(2, 1, 3),
      queryFn: () => Promise.resolve({ season: 1, number: 3, title: 'Expired Visited Episode' }),
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });
    await sourceClient.query({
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

  it('keeps Tier 1 watched, hidden, and progress overview queries forever while expiring Tier 2 per-Show progress after 14 days', async () => {
    const persister = createIndexedDbPersister({ dbName });
    const sourceClient = new QueryClient();

    await sourceClient.query({
      queryKey: queryKeys.showsWatched(),
      queryFn: () => Promise.resolve([{ show: { ids: { trakt: 1 } } }]),
      staleTime: Infinity,
      gcTime: Infinity,
      meta: { persist: true },
    });
    await sourceClient.query({
      queryKey: queryKeys.showsHidden(),
      queryFn: () => Promise.resolve([{ show: { ids: { trakt: 2 } } }]),
      staleTime: Infinity,
      gcTime: Infinity,
      meta: { persist: true },
    });
    await sourceClient.query({
      queryKey: queryKeys.showsProgressOverview(),
      queryFn: () => Promise.resolve({ '1': { aired: 10, completed: 4 } }),
      staleTime: Infinity,
      gcTime: Infinity,
      meta: { persist: true },
    });
    await sourceClient.query({
      queryKey: queryKeys.showProgress(1),
      queryFn: () => Promise.resolve({ aired: 10, completed: 4, seasons: [] }),
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });
    await sourceClient.query({
      queryKey: queryKeys.showProgress(2),
      queryFn: () => Promise.resolve({ aired: 5, completed: 1, seasons: [] }),
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      meta: { persist: true },
    });

    const dehydrated = dehydrate(sourceClient, { shouldDehydrateQuery });
    const expiredTimestamp = Date.now() - TIER_2_GC_TIME - 60_000;
    for (const query of dehydrated.queries) {
      if (
        query.queryKey[0] === queryKeys.showsWatched()[0] ||
        query.queryKey[0] === queryKeys.showsHidden()[0] ||
        query.queryKey[0] === queryKeys.showsProgressOverview()[0] ||
        (query.queryKey[0] === queryKeys.showProgresses()[0] && query.queryKey[1] === 2)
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

    expect(restoredClient.getQueryData(queryKeys.showsWatched())).toEqual([
      { show: { ids: { trakt: 1 } } },
    ]);
    expect(
      restoredClient.getQueryCache().find({ queryKey: queryKeys.showsWatched() })?.gcTime,
    ).toBe(Infinity);
    expect(restoredClient.getQueryData(queryKeys.showsHidden())).toEqual([
      { show: { ids: { trakt: 2 } } },
    ]);
    expect(restoredClient.getQueryCache().find({ queryKey: queryKeys.showsHidden() })?.gcTime).toBe(
      Infinity,
    );
    expect(restoredClient.getQueryData(queryKeys.showsProgressOverview())).toEqual({
      '1': { aired: 10, completed: 4 },
    });
    expect(
      restoredClient.getQueryCache().find({ queryKey: queryKeys.showsProgressOverview() })?.gcTime,
    ).toBe(Infinity);

    expect(restoredClient.getQueryData(queryKeys.showProgress(1))).toEqual({
      aired: 10,
      completed: 4,
      seasons: [],
    });
    const freshDetailQuery = restoredClient
      .getQueryCache()
      .find({ queryKey: queryKeys.showProgress(1) });
    expect(freshDetailQuery?.gcTime).toBe(TIER_2_GC_TIME);
    expect(freshDetailQuery?.state.isInvalidated).toBe(false);
    expect(restoredClient.getQueryData(queryKeys.showProgress(2))).toBeUndefined();
  });

  it('persists only page 1 of History while keeping scrolled pages in memory, and keeps stats and lastActivity in Tier 1 forever', async () => {
    const firstPersister = createIndexedDbPersister({ dbName });
    const { queryClient: firstClient, persistence: firstPersistence } =
      setupPersistence(firstPersister);
    await firstPersistence.whenRestored();

    await firstClient.infiniteQuery({
      queryKey: queryKeys.history(),
      queryFn: ({ pageParam }) => Promise.resolve([{ id: pageParam }]),
      initialPageParam: 1,
      pages: 2,
      getNextPageParam: (_lastPage, _pages, lastPageParam) => lastPageParam + 1,
      staleTime: Infinity,
      gcTime: Infinity,
      meta: { persist: true },
    });
    await firstClient.query({
      queryKey: queryKeys.stats(),
      queryFn: () => Promise.resolve({ episodes: { minutes: 120 } }),
      staleTime: Infinity,
      gcTime: Infinity,
      meta: { persist: true },
    });
    await firstClient.query({
      queryKey: queryKeys.lastActivity(),
      queryFn: () => Promise.resolve({ all: '2026-01-01T00:00:00.000Z' }),
      staleTime: Infinity,
      gcTime: Infinity,
      meta: { persist: true },
    });

    expect(firstClient.getQueryData(queryKeys.history())).toEqual({
      pages: [[{ id: 1 }], [{ id: 2 }]],
      pageParams: [1, 2],
    });

    const saved = await firstPersister.restoreClient();
    const expiredTimestamp = Date.now() - TIER_2_GC_TIME - 60_000;
    for (const query of saved?.clientState.queries ?? []) {
      query.state.dataUpdatedAt = expiredTimestamp;
    }
    if (saved) {
      await firstPersister.persistClient(saved);
    }

    const persistedHistory = saved?.clientState.queries.find(
      (query) => query.queryKey[0] === queryKeys.history()[0],
    );
    expect(persistedHistory?.state.data).toEqual({
      pages: [[{ id: 1 }]],
      pageParams: [1],
    });

    TestBed.resetTestingModule();

    const secondPersister = createIndexedDbPersister({ dbName });
    const { queryClient: secondClient, persistence: secondPersistence } =
      setupPersistence(secondPersister);
    await secondPersistence.whenRestored();

    expect(secondClient.getQueryData(queryKeys.history())).toEqual({
      pages: [[{ id: 1 }]],
      pageParams: [1],
    });
    expect(secondClient.getQueryCache().find({ queryKey: queryKeys.history() })?.gcTime).toBe(
      Infinity,
    );
    expect(secondClient.getQueryData(queryKeys.stats())).toEqual({ episodes: { minutes: 120 } });
    expect(secondClient.getQueryCache().find({ queryKey: queryKeys.stats() })?.gcTime).toBe(
      Infinity,
    );
    expect(secondClient.getQueryData(queryKeys.lastActivity())).toEqual({
      all: '2026-01-01T00:00:00.000Z',
    });
    expect(secondClient.getQueryCache().find({ queryKey: queryKeys.lastActivity() })?.gcTime).toBe(
      Infinity,
    );
  });

  it('skips persistClient writes when only non-persisted queries change', async () => {
    const persistSpy = vi.fn().mockResolvedValue(undefined);
    const spyPersister: Persister = {
      persistClient: persistSpy,
      restoreClient: vi.fn().mockResolvedValue(undefined),
      removeClient: vi.fn().mockResolvedValue(undefined),
    };
    const { queryClient, persistence } = setupPersistence(spyPersister);
    await persistence.whenRestored();

    await queryClient.query({
      queryKey: ['persistedShow'],
      queryFn: () => Promise.resolve({ id: 1 }),
      meta: { persist: true },
    });
    const writesAfterPersisted = persistSpy.mock.calls.length;
    expect(writesAfterPersisted).toBeGreaterThan(0);

    await queryClient.query({
      queryKey: ['ephemeralShowPeople', 1],
      queryFn: () => Promise.resolve({ cast: [] }),
    });
    await queryClient.query({
      queryKey: ['ephemeralEpisodes', 1],
      queryFn: () => Promise.resolve({ '1': [] }),
      meta: { persist: false },
    });

    expect(persistSpy).toHaveBeenCalledTimes(writesAfterPersisted);
  });
});
