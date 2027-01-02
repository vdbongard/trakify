import { inject, signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import {
  type PersistedClient,
  type Persister,
  withPersistQueryClient,
} from '@tanstack/angular-query-persist-client';
import { EMPTY, Observable } from 'rxjs';
import { SyncService } from './sync.service';
import { SyncStepsService } from './sync-steps.service';
import { AuthService } from '@core/auth/auth.service';
import { ConfigService } from '@core/config/config.service';
import { QueryPersistenceService } from '@core/query/query-persistence.service';
import { ShowService } from '@core/data/shows/show.service';
import { ListService } from '@core/data/lists/list.service';
import { TranslationService } from '@core/data/translations/translation.service';
import { EpisodeService } from '@core/data/episodes/episode.service';
import { TmdbService } from '@core/data/tmdb/tmdb.service';
import { SeasonService } from '@core/data/episodes/season.service';
import { InfoService } from '@core/data/shows/info.service';
import { mockShow } from '@shared/mocks/mockShow';
import { deleteIndexedDb } from '@shared/mocks/indexed-db';
import { queryKeys } from '@core/query/query-keys';
import { LEGACY_SERVER_CACHE_STORAGE_KEYS, QUERY_CACHE_DB_NAME } from '@constants';
import { createIndexedDbPersister, QUERY_PERSISTER } from '@core/query/query-persistence';
import { resetRateLimit } from '@core/http/rate-limit';
import { LocalStorage } from '@type/Enum';
import type { ShowProgress } from '@type/trakt/progress';
import type { Show, ShowWatched } from '@type/trakt/show';
import type { LastActivity } from '@type/trakt/user';

function makeLastActivity(
  date: string,
  overrides: {
    episodesWatchedAt?: string;
    showsHiddenAt?: string;
    watchlistUpdatedAt?: string;
    listsUpdatedAt?: string;
  } = {},
): LastActivity {
  return {
    all: date,
    movies: {
      watched_at: date,
      collected_at: date,
      rated_at: date,
      watchlisted_at: date,
      recommendations_at: date,
      commented_at: date,
      paused_at: date,
      hidden_at: date,
    },
    episodes: {
      watched_at: overrides.episodesWatchedAt ?? date,
      collected_at: date,
      rated_at: date,
      watchlisted_at: date,
      commented_at: date,
      paused_at: date,
    },
    shows: {
      rated_at: date,
      watchlisted_at: date,
      recommendations_at: date,
      commented_at: date,
      hidden_at: overrides.showsHiddenAt ?? date,
    },
    comments: {
      liked_at: date,
      blocked_at: date,
    },
    lists: {
      liked_at: date,
      updated_at: overrides.listsUpdatedAt ?? date,
      commented_at: date,
    },
    watchlist: {
      updated_at: overrides.watchlistUpdatedAt ?? date,
    },
    recommendations: {
      updated_at: date,
    },
    account: {
      settings_at: date,
      followed_at: date,
      following_at: date,
      pending_at: date,
      requested_at: date,
    },
    collaborations: {
      updated_at: date,
    },
    saved_filters: {
      updated_at: date,
    },
    seasons: {
      rated_at: date,
      watchlisted_at: date,
      commented_at: date,
      hidden_at: date,
    },
  };
}

function makeShow(traktId: number, title = `Show ${traktId}`): Show {
  return {
    ...mockShow,
    title,
    ids: {
      ...mockShow.ids,
      trakt: traktId,
      slug: `show-${traktId}`,
      tmdb: traktId * 100,
    },
  };
}

function makeWatched(show: Show): ShowWatched {
  return {
    last_updated_at: null,
    last_watched_at: '2026-01-01T00:00:00.000Z',
    plays: 1,
    reset_at: null,
    show,
  };
}

function makeDetailProgress(overrides: Partial<ShowProgress> = {}): ShowProgress {
  return {
    aired: 10,
    completed: 4,
    last_episode: null,
    last_watched_at: '2026-01-01T00:00:00.000Z',
    next_episode: null,
    reset_at: null,
    seasons: [],
    ...overrides,
  };
}

describe('SyncService integration (QueryClient + IndexedDB)', () => {
  let dbName: string;
  let queryClient: QueryClient;
  let httpMock: HttpTestingController;
  let authIsLoggedIn: WritableSignal<boolean>;
  let syncService: SyncService;
  let showService: ShowService;
  let infoService: InfoService;
  let configService: ConfigService;
  let persistence: QueryPersistenceService;

  function configure(options?: {
    loggedIn?: boolean;
    persister?: Persister;
    withPersistence?: boolean;
  }): void {
    TestBed.resetTestingModule();
    resetRateLimit();
    authIsLoggedIn = signal(options?.loggedIn ?? true);
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const persister = options?.persister ?? createIndexedDbPersister({ dbName });
    const usePersistence = options?.withPersistence ?? true;

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ...(usePersistence
          ? [
              { provide: QUERY_PERSISTER, useValue: persister },
              provideTanStackQuery(
                () => queryClient,
                withPersistQueryClient(() =>
                  inject(QueryPersistenceService).createPersistOptions(),
                ),
              ),
            ]
          : [provideTanStackQuery(() => queryClient)]),
        { provide: AuthService, useValue: { isLoggedIn: authIsLoggedIn } },
        {
          provide: MatSnackBar,
          useValue: {
            open: vi.fn(() => ({ onAction: (): Observable<unknown> => EMPTY })),
          },
        },
        ConfigService,
        ShowService,
        ListService,
        TranslationService,
        EpisodeService,
        TmdbService,
        SeasonService,
        InfoService,
        SyncService,
      ],
    });

    httpMock = TestBed.inject(HttpTestingController);
    persistence = TestBed.inject(QueryPersistenceService);
    configService = TestBed.inject(ConfigService);
    showService = TestBed.inject(ShowService);
    infoService = TestBed.inject(InfoService);
    syncService = TestBed.inject(SyncService);
  }

  beforeEach(() => {
    localStorage.clear();
    dbName = `${QUERY_CACHE_DB_NAME}-sync-int-${crypto.randomUUID()}`;
  });

  afterEach(async () => {
    try {
      httpMock?.verify();
    } finally {
      TestBed.resetTestingModule();
      localStorage.clear();
      await deleteIndexedDb(dbName);
    }
  });

  it('persists lastActivity as a Tier 1 query in QueryClient and IndexedDB only on zero-failure Sync', async () => {
    const firstPersister = createIndexedDbPersister({ dbName });
    localStorage.setItem(
      LocalStorage.CONFIG,
      JSON.stringify({ language: 'en-US', lastFetchedAt: { sync: new Date().toISOString() } }),
    );
    configure({ loggedIn: true, persister: firstPersister });
    await persistence.whenRestored();
    queryClient.setQueryData(queryKeys.showsWatched(), []);

    const activity = makeLastActivity('2026-05-01T12:00:00.000Z');
    const syncPromise = syncService.sync(activity, { force: true });

    await vi.waitFor(() => {
      httpMock
        .expectOne(
          (request) =>
            request.url.includes('/sync/watched/shows') && request.url.includes('page=1'),
        )
        .flush([]);
      httpMock
        .expectOne(
          (request) =>
            request.url.includes('/users/hidden/progress_watched') &&
            request.url.includes('page=1'),
        )
        .flush([]);
      httpMock.expectOne((request) => request.url.includes('/users/me/watchlist/shows')).flush([]);
      httpMock.expectOne((request) => request.url.includes('/users/me/lists')).flush([]);
    });

    await vi.waitFor(() => {
      httpMock
        .expectOne(
          (request) =>
            request.url.includes('/sync/progress/watched') && request.url.includes('page=1'),
        )
        .flush([]);
    });

    await syncPromise;

    expect(queryClient.getQueryData(queryKeys.lastActivity())).toEqual(activity);
    expect(queryClient.getQueryCache().find({ queryKey: queryKeys.lastActivity() })?.gcTime).toBe(
      Infinity,
    );
    expect(localStorage.getItem('lastActivity')).toBeNull();

    const persisted = await firstPersister.restoreClient();
    expect(
      persisted?.clientState.queries.find((q) => q.queryKey[0] === queryKeys.lastActivity()[0])
        ?.state.data,
    ).toEqual(activity);

    configure({ loggedIn: false });
    await persistence.whenRestored();

    expect(queryClient.getQueryData(queryKeys.lastActivity())).toEqual(activity);
  });

  it('waits for IndexedDB hydration and skips redundant login Sync when showsWatched is cached (including empty array)', async () => {
    const persister = createIndexedDbPersister({ dbName });
    localStorage.setItem(
      LocalStorage.CONFIG,
      JSON.stringify({ language: 'en-US', lastFetchedAt: { sync: new Date().toISOString() } }),
    );

    configure({ loggedIn: false, persister });
    await persistence.whenRestored();
    queryClient.setQueryData(queryKeys.showsWatched(), []);
    expect(await persister.restoreClient()).toBeDefined();

    TestBed.resetTestingModule();

    let resolveRestore!: (value: PersistedClient | undefined) => void;
    const saved = await persister.restoreClient();
    const delayedPersister: Persister = {
      persistClient: (client) => persister.persistClient(client),
      restoreClient: () =>
        new Promise((resolve) => {
          resolveRestore = resolve;
        }),
      removeClient: () => persister.removeClient(),
    };

    vi.useFakeTimers();
    try {
      configure({ loggedIn: true, persister: delayedPersister });

      await vi.advanceTimersByTimeAsync(150);
      httpMock.expectNone((request) => request.url.includes('/sync/last_activities'));

      resolveRestore(saved);
      await persistence.whenRestored();
      await vi.advanceTimersByTimeAsync(50);

      expect(showService.hasShowsWatchedCache()).toBe(true);
      httpMock.expectNone((request) => request.url.includes('/sync/last_activities'));
    } finally {
      vi.useRealTimers();
    }
  });

  it('invalidates stats, trims multi-page history to page 1, and invalidates cached showProgress when episodes.watched_at advances', async () => {
    const show1 = makeShow(1, 'Breaking Bad');
    const previous = makeLastActivity('2026-05-01T10:00:00.000Z');
    const newer = makeLastActivity('2026-05-01T10:00:00.000Z', {
      episodesWatchedAt: '2026-05-02T10:00:00.000Z',
    });

    localStorage.setItem(
      LocalStorage.CONFIG,
      JSON.stringify({ language: 'en-US', lastFetchedAt: { sync: new Date().toISOString() } }),
    );
    configure({ loggedIn: true, withPersistence: false });
    queryClient.setQueryData(queryKeys.lastActivity(), previous);
    queryClient.setQueryData(queryKeys.showsWatched(), [makeWatched(show1)]);
    queryClient.setQueryData(queryKeys.showsHidden(), []);
    queryClient.setQueryData(queryKeys.watchlist(), []);
    queryClient.setQueryData(queryKeys.lists(), []);
    queryClient.setQueryData(queryKeys.stats(), { episodes: { minutes: 60 } });
    queryClient.setQueryData(queryKeys.history(), {
      pages: [[{ id: 1 }], [{ id: 2 }]],
      pageParams: [1, 2],
    });
    queryClient.setQueryData(queryKeys.showProgress(1), makeDetailProgress({ completed: 4 }));

    const syncPromise = syncService.sync(newer);

    await vi.waitFor(() => {
      const request = httpMock.expectOne(
        (r) => r.url.includes('/sync/watched/shows') && r.url.includes('page=1'),
      );
      request.flush([makeWatched(show1)]);
    });
    await vi.waitFor(() => {
      httpMock
        .expectOne((r) => r.url.includes('/sync/watched/shows') && r.url.includes('page=2'))
        .flush([]);
    });
    await vi.waitFor(() => {
      const request = httpMock.expectOne(
        (r) => r.url.includes('/sync/progress/watched') && r.url.includes('page=1'),
      );
      request.flush([{ show: show1, progress: makeDetailProgress({ completed: 4 }) }]);
    });
    await vi.waitFor(() => {
      httpMock
        .expectOne((r) => r.url.includes('/sync/progress/watched') && r.url.includes('page=2'))
        .flush([]);
    });

    await syncPromise;

    expect(queryClient.getQueryState(queryKeys.stats())?.isInvalidated).toBe(true);
    expect(queryClient.getQueryData(queryKeys.history())).toEqual({
      pages: [[{ id: 1 }]],
      pageParams: [1],
    });
    expect(queryClient.getQueryState(queryKeys.history())?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(queryKeys.showProgress(1))?.isInvalidated).toBe(true);
  });

  it('keeps stats and history fresh when episodes.watched_at did not advance, while invalidating showProgress whose overview aired count changed', async () => {
    const show1 = makeShow(1, 'Breaking Bad');
    const show2 = makeShow(2, 'The Wire');
    const sameActivity = makeLastActivity('2026-05-01T10:00:00.000Z');

    configure({ loggedIn: true, withPersistence: false });
    queryClient.setQueryData(queryKeys.lastActivity(), sameActivity);
    queryClient.setQueryData(queryKeys.showsWatched(), [makeWatched(show1), makeWatched(show2)]);
    queryClient.setQueryData(queryKeys.showsHidden(), []);
    queryClient.setQueryData(queryKeys.watchlist(), []);
    queryClient.setQueryData(queryKeys.lists(), []);
    queryClient.setQueryData(queryKeys.stats(), { episodes: { minutes: 60 } });
    queryClient.setQueryData(queryKeys.history(), {
      pages: [[{ id: 1 }], [{ id: 2 }]],
      pageParams: [1, 2],
    });
    queryClient.setQueryData(
      queryKeys.showProgress(1),
      makeDetailProgress({ aired: 10, completed: 4 }),
    );
    queryClient.setQueryData(
      queryKeys.showProgress(2),
      makeDetailProgress({ aired: 10, completed: 4 }),
    );

    const syncPromise = syncService.sync(sameActivity);

    await vi.waitFor(() => {
      const request = httpMock.expectOne(
        (r) => r.url.includes('/sync/progress/watched') && r.url.includes('page=1'),
      );
      request.flush([
        { show: show1, progress: makeDetailProgress({ aired: 11, completed: 4 }) },
        { show: show2, progress: makeDetailProgress({ aired: 10, completed: 4 }) },
      ]);
    });
    await vi.waitFor(() => {
      httpMock
        .expectOne((r) => r.url.includes('/sync/progress/watched') && r.url.includes('page=2'))
        .flush([]);
    });

    await syncPromise;

    expect(queryClient.getQueryState(queryKeys.stats())?.isInvalidated).toBe(false);
    expect(queryClient.getQueryState(queryKeys.history())?.isInvalidated).toBe(false);
    expect(queryClient.getQueryData(queryKeys.history())).toEqual({
      pages: [[{ id: 1 }], [{ id: 2 }]],
      pageParams: [1, 2],
    });
    expect(queryClient.getQueryState(queryKeys.showProgress(1))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(queryKeys.showProgress(2))?.isInvalidated).toBe(false);
  });

  it('commits Step 1 bulk writes in one batch so a hidden show never flashes visible between responses', async () => {
    const visibleShow = makeShow(1, 'Breaking Bad');
    const hiddenShow = makeShow(2, 'Hidden Show');

    localStorage.setItem(
      LocalStorage.CONFIG,
      JSON.stringify({ language: 'en-US', lastFetchedAt: { sync: new Date().toISOString() } }),
    );
    configure({ loggedIn: true, withPersistence: false });
    queryClient.setQueryData(queryKeys.showsWatched(), []);
    const filteredShows = infoService.getShowsFilteredAndSorted();

    const syncPromise = syncService.sync(makeLastActivity('2026-05-01T10:00:00.000Z'), {
      force: true,
    });

    const watchedRequest1 = await vi.waitFor(() =>
      httpMock.expectOne((r) => r.url.includes('/sync/watched/shows') && r.url.includes('page=1')),
    );
    const hiddenRequest1 = httpMock.expectOne(
      (r) => r.url.includes('/users/hidden/progress_watched') && r.url.includes('page=1'),
    );
    const watchlistRequest = httpMock.expectOne((r) => r.url.includes('/users/me/watchlist/shows'));
    const listsRequest = httpMock.expectOne((r) => r.url.includes('/users/me/lists'));

    watchedRequest1.flush([makeWatched(visibleShow), makeWatched(hiddenShow)]);
    const watchedRequest2 = await vi.waitFor(() =>
      httpMock.expectOne((r) => r.url.includes('/sync/watched/shows') && r.url.includes('page=2')),
    );
    watchedRequest2.flush([]);
    await Promise.resolve();

    expect(filteredShows().map((info) => info.show.ids.trakt)).toEqual([]);

    hiddenRequest1.flush([
      { hidden_at: '2026-05-01T00:00:00.000Z', show: hiddenShow, type: 'show' },
    ]);
    const hiddenRequest2 = await vi.waitFor(() =>
      httpMock.expectOne(
        (r) => r.url.includes('/users/hidden/progress_watched') && r.url.includes('page=2'),
      ),
    );
    hiddenRequest2.flush([]);
    watchlistRequest.flush([]);
    listsRequest.flush([]);

    await vi.waitFor(() => {
      httpMock
        .expectOne((r) => r.url.includes('/sync/progress/watched') && r.url.includes('page=1'))
        .flush([]);
    });

    await syncPromise;

    expect(filteredShows().map((info) => info.show.ids.trakt)).toEqual([1]);
  });

  it('syncAll clears QueryClient and IndexedDB snapshot before running a full Sync while preserving config and favorites', async () => {
    const persister = createIndexedDbPersister({ dbName });
    localStorage.setItem(
      LocalStorage.CONFIG,
      JSON.stringify({ language: 'en-US', lastFetchedAt: { sync: new Date().toISOString() } }),
    );
    localStorage.setItem(LocalStorage.FAVORITES, JSON.stringify([42]));

    configure({ loggedIn: false, persister });
    await persistence.whenRestored();
    queryClient.setQueryData(queryKeys.showsWatched(), [makeWatched(makeShow(999, 'Stale Show'))]);
    await queryClient.query({
      queryKey: queryKeys.stats(),
      queryFn: () => Promise.resolve({ episodes: { minutes: 999 } }),
      staleTime: Infinity,
      gcTime: Infinity,
      meta: { persist: true },
    });
    expect(await persister.restoreClient()).toBeDefined();

    configure({ loggedIn: true, persister });
    await persistence.whenRestored();
    expect(queryClient.getQueryData(queryKeys.showsWatched())).toHaveLength(1);
    expect(queryClient.getQueryData(queryKeys.stats())).toEqual({ episodes: { minutes: 999 } });

    const removeClientSpy = vi.spyOn(persister, 'removeClient');
    const syncAllPromise = syncService.syncAll();

    const lastActivityRequest = await vi.waitFor(() =>
      httpMock.expectOne((r) => r.url.includes('/sync/last_activities')),
    );
    expect(removeClientSpy).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(queryKeys.stats())).toBeUndefined();
    expect(queryClient.getQueryData(queryKeys.showsWatched())).toBeUndefined();

    lastActivityRequest.flush(makeLastActivity('2026-05-02T10:00:00.000Z'));

    await vi.waitFor(() => {
      httpMock
        .expectOne((r) => r.url.includes('/sync/watched/shows') && r.url.includes('page=1'))
        .flush([]);
      httpMock
        .expectOne(
          (r) => r.url.includes('/users/hidden/progress_watched') && r.url.includes('page=1'),
        )
        .flush([]);
      httpMock.expectOne((r) => r.url.includes('/users/me/watchlist/shows')).flush([]);
      httpMock.expectOne((r) => r.url.includes('/users/me/lists')).flush([]);
    });
    await vi.waitFor(() => {
      httpMock
        .expectOne((r) => r.url.includes('/sync/progress/watched') && r.url.includes('page=1'))
        .flush([]);
    });

    await syncAllPromise;

    expect(localStorage.getItem(LocalStorage.FAVORITES)).toBe(JSON.stringify([42]));
    expect(configService.config.signal().language).toBe('en-US');
    expect(queryClient.getQueryData(queryKeys.lastActivity())).toEqual(
      makeLastActivity('2026-05-02T10:00:00.000Z'),
    );
  });

  it('cleans up legacy localStorage keys on startup without touching OAuth, config, or favorites and triggers one automatic Sync', async () => {
    for (const key of LEGACY_SERVER_CACHE_STORAGE_KEYS) {
      localStorage.setItem(key, JSON.stringify({ legacy: key }));
    }
    localStorage.setItem('access_token', 'oauth-access');
    localStorage.setItem('refresh_token', 'oauth-refresh');
    localStorage.setItem(
      LocalStorage.CONFIG,
      JSON.stringify({ language: 'en-US', lastFetchedAt: { sync: new Date().toISOString() } }),
    );
    localStorage.setItem(LocalStorage.FAVORITES, JSON.stringify([7]));

    configure({ loggedIn: true });

    for (const key of LEGACY_SERVER_CACHE_STORAGE_KEYS) {
      expect(localStorage.getItem(key)).toBeNull();
    }
    expect(localStorage.getItem('access_token')).toBe('oauth-access');
    expect(localStorage.getItem('refresh_token')).toBe('oauth-refresh');
    expect(localStorage.getItem(LocalStorage.FAVORITES)).toBe(JSON.stringify([7]));

    const activityRequest = await vi.waitFor(() =>
      httpMock.expectOne((r) => r.url.includes('/sync/last_activities')),
    );
    activityRequest.flush(makeLastActivity('2026-05-03T10:00:00.000Z'));

    await vi.waitFor(() => {
      httpMock
        .expectOne((r) => r.url.includes('/sync/watched/shows') && r.url.includes('page=1'))
        .flush([]);
      httpMock
        .expectOne(
          (r) => r.url.includes('/users/hidden/progress_watched') && r.url.includes('page=1'),
        )
        .flush([]);
      httpMock.expectOne((r) => r.url.includes('/users/me/watchlist/shows')).flush([]);
      httpMock.expectOne((r) => r.url.includes('/users/me/lists')).flush([]);
    });
    await vi.waitFor(() => {
      httpMock
        .expectOne((r) => r.url.includes('/sync/progress/watched') && r.url.includes('page=1'))
        .flush([]);
    });

    await vi.waitFor(() => {
      expect(queryClient.getQueryData(queryKeys.showsWatched())).toEqual([]);
      expect(queryClient.getQueryData(queryKeys.lastActivity())).toEqual(
        makeLastActivity('2026-05-03T10:00:00.000Z'),
      );
    });
  });

  it('respects ?sync=0 on login even when cache is empty, and syncs when lastFetchedAt.sync is older than 1 hour', async () => {
    const originalUrl = window.location.href;
    window.history.replaceState({}, '', '#/?sync=0');
    vi.useFakeTimers();
    try {
      configure({ loggedIn: true, withPersistence: false });
      await vi.advanceTimersByTimeAsync(150);
      httpMock.expectNone((r) => r.url.includes('/sync/last_activities'));
    } finally {
      vi.useRealTimers();
      window.history.replaceState({}, '', originalUrl);
    }

    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    localStorage.setItem(
      LocalStorage.CONFIG,
      JSON.stringify({ language: 'en-US', lastFetchedAt: { sync: twoHoursAgo } }),
    );
    const persister = createIndexedDbPersister({ dbName });
    configure({ loggedIn: false, persister });
    await persistence.whenRestored();
    queryClient.setQueryData(queryKeys.showsWatched(), []);
    queryClient.setQueryData(
      queryKeys.lastActivity(),
      makeLastActivity('2026-05-01T10:00:00.000Z'),
    );
    expect(await persister.restoreClient()).toBeDefined();

    configure({ loggedIn: true, persister });
    const activityRequest = await vi.waitFor(() =>
      httpMock.expectOne((r) => r.url.includes('/sync/last_activities')),
    );
    activityRequest.flush(makeLastActivity('2026-05-01T10:00:00.000Z'));

    await vi.waitFor(() => {
      httpMock
        .expectOne(
          (r) => r.url.includes('/users/hidden/progress_watched') && r.url.includes('page=1'),
        )
        .flush([]);
      httpMock.expectOne((r) => r.url.includes('/users/me/watchlist/shows')).flush([]);
      httpMock.expectOne((r) => r.url.includes('/users/me/lists')).flush([]);
    });
    await vi.waitFor(() => {
      httpMock
        .expectOne((r) => r.url.includes('/sync/progress/watched') && r.url.includes('page=1'))
        .flush([]);
    });
  });

  it('evicts orphaned Show Progress, translations, and Tier 1 watchlist Episodes via QueryClient', async () => {
    const activeShow = makeShow(1, 'Breaking Bad');
    const orphanShowId = 999;

    localStorage.setItem(
      LocalStorage.CONFIG,
      JSON.stringify({ language: 'en-US', lastFetchedAt: { sync: new Date().toISOString() } }),
    );
    configure({ loggedIn: true, withPersistence: false });
    queryClient.setQueryData(queryKeys.showsWatched(), [makeWatched(activeShow)]);
    queryClient.setQueryData(queryKeys.showsHidden(), []);
    queryClient.setQueryData(queryKeys.watchlist(), []);
    queryClient.setQueryData(queryKeys.lists(), []);
    queryClient.setQueryData(queryKeys.showProgress(orphanShowId), makeDetailProgress());
    queryClient.setQueryData(queryKeys.showTranslation(orphanShowId, 'de-DE'), {
      title: 'Orphan DE',
    });
    queryClient.setQueryData(queryKeys.episodeTranslation(orphanShowId, 1, 1, 'de-DE'), {
      title: 'Orphan Ep DE',
    });
    await queryClient.query({
      queryKey: queryKeys.episode(orphanShowId, 1, 1),
      queryFn: () =>
        Promise.resolve({
          ids: { trakt: 99901, tmdb: null },
          season: 1,
          number: 1,
          title: 'Orphan Pilot',
        }),
      staleTime: Infinity,
      gcTime: Infinity,
      meta: { persist: true, tier: 1 },
    });

    await TestBed.inject(SyncStepsService).removeUnused();

    expect(queryClient.getQueryData(queryKeys.showProgress(orphanShowId))).toBeUndefined();
    expect(
      queryClient.getQueryData(queryKeys.showTranslation(orphanShowId, 'de-DE')),
    ).toBeUndefined();
    expect(
      queryClient.getQueryData(queryKeys.episodeTranslation(orphanShowId, 1, 1, 'de-DE')),
    ).toBeUndefined();
    expect(queryClient.getQueryData(queryKeys.episode(orphanShowId, 1, 1))).toBeUndefined();
  });
});
