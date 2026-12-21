import { inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { withPersistQueryClient } from '@tanstack/angular-query-persist-client';
import { ShowService } from './show.service';
import { ShowApiService } from './show.api.service';
import type { ShowsProgressOverviewMap } from '@type/ShowProgress';
import { ListService } from '../../lists/data/list.service';
import { TranslationService } from './translation.service';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { deleteIndexedDb } from '@shared/mocks/indexed-db';
import { QUERY_CACHE_DB_NAME, TIER_2_GC_TIME } from '@constants';
import { createIndexedDbPersister, QUERY_PERSISTER } from '@shared/query-persistence';
import { queryKeys } from '@shared/query-keys';
import { resetRateLimit } from '@operator/rateLimit';
import { LocalStorage } from '@type/Enum';
import type { Episode } from '@type/trakt/episode';
import type { ShowProgress, ShowProgressCompact } from '@type/trakt/progress';
import type { Show, ShowHidden, ShowWatched } from '@type/trakt/show';
import { mockShow } from '@shared/mocks/mockShow';

function makeShow(traktId: number, title: string, slug = `show-${traktId}`): Show {
  return {
    ...mockShow,
    title,
    ids: {
      ...mockShow.ids,
      trakt: traktId,
      slug,
      tmdb: traktId * 10,
      imdb: `tt${traktId}`,
      tvdb: traktId,
      tvrage: traktId,
    },
  };
}

function makeWatched(show: Show): ShowWatched {
  return {
    last_updated_at: '2026-01-01T00:00:00.000Z',
    last_watched_at: '2026-01-01T00:00:00.000Z',
    plays: 1,
    reset_at: null,
    show,
  };
}

function makeHidden(show: Show): ShowHidden {
  return {
    hidden_at: '2026-01-01T00:00:00.000Z',
    show,
    type: 'show',
  };
}

function makeCompact(overrides: Partial<ShowProgressCompact> = {}): ShowProgressCompact {
  return {
    aired: 10,
    completed: 5,
    last_episode: null,
    last_watched_at: '2026-01-01T00:00:00.000Z',
    next_episode: {
      ids: { trakt: 20, tmdb: 20, imdb: 'tt20', tvdb: 20, tvrage: 20 },
      season: 1,
      number: 2,
      title: 'Ep 2',
    },
    reset_at: null,
    ...overrides,
  };
}

function makeDetail(overrides: Partial<ShowProgress> = {}): ShowProgress {
  return {
    aired: 10,
    completed: 5,
    last_episode: null,
    last_watched_at: '2026-01-01T00:00:00.000Z',
    next_episode: {
      ids: { trakt: 20, tmdb: 20, imdb: 'tt20', tvdb: 20, tvrage: 20 },
      season: 1,
      number: 2,
      title: 'Ep 2',
    },
    reset_at: null,
    seasons: [
      {
        number: 1,
        aired: 10,
        completed: 5,
        title: 'Season 1',
        episodes: [
          { number: 1, completed: true, last_watched_at: '2026-01-01T00:00:00.000Z' },
          { number: 2, completed: false, last_watched_at: null },
        ],
      },
    ],
    ...overrides,
  };
}

describe('ShowService', () => {
  let service: ShowService;
  let api: ShowApiService;
  let httpMock: HttpTestingController;
  let queryClient: QueryClient;
  let showTranslationsMap: ReturnType<typeof signal<Record<number, { title?: string }>>>;
  let translationServiceMock: {
    translateShow: ReturnType<typeof vi.fn>;
    ensureShowTranslation: ReturnType<typeof vi.fn>;
    ensureShowsTranslations: ReturnType<typeof vi.fn>;
  };
  let listServiceMock: {
    watchlist: ReturnType<typeof signal<{ show: Show }[]>>;
  };

  beforeEach(() => {
    resetRateLimit();
    localStorage.clear();

    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    showTranslationsMap = signal<Record<number, { title?: string }>>({});
    translationServiceMock = {
      translateShow: vi.fn((show: Show) => {
        const translation = showTranslationsMap()[show.ids.trakt];
        return translation?.title ? { ...show, title: translation.title } : { ...show };
      }),
      ensureShowTranslation: vi.fn(() => Promise.resolve(undefined)),
      ensureShowsTranslations: vi.fn(() => Promise.resolve()),
    };
    listServiceMock = {
      watchlist: signal<{ show: Show }[]>([]),
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
        { provide: ListService, useValue: listServiceMock },
        { provide: TranslationService, useValue: translationServiceMock },
      ],
    });

    service = TestBed.inject(ShowService);
    api = TestBed.inject(ShowApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('requests the requested page and limit for show search', async () => {
    const promise = api.fetchSearchForShows('from', 2, 20);
    await Promise.resolve();
    httpMock
      .expectOne((request) => request.url.includes('/search/show?query=from&page=2&limit=20'))
      .flush([]);

    const shows = await promise;
    expect(shows).toEqual([]);
  });

  it('warms the Show translation before the Show resolves and reuses cached Show without refetching', async () => {
    const firstPromise = service.fetchShow('test-show');
    await Promise.resolve();
    httpMock.expectOne((request) => request.url.endsWith('/shows/test-show')).flush(mockShow);

    const show = await firstPromise;
    const cached = await service.fetchShow('test-show');

    expect(show).toEqual(mockShow);
    expect(cached).toEqual(mockShow);
    expect(translationServiceMock.ensureShowsTranslations).toHaveBeenCalledTimes(1);
    expect(translationServiceMock.ensureShowsTranslations).toHaveBeenCalledWith([mockShow]);
    expect(queryClient.getQueryData(queryKeys.show('test-show'))).toEqual(mockShow);
  });

  describe('showQueryOptions and persisted Show detail cache', () => {
    it('configures Tier 2 persistence options and disables blank slugs', () => {
      const options = api.showQueryOptions('test-show');

      expect(options.queryKey).toEqual(queryKeys.show('test-show'));
      expect(options.enabled).toBe(true);
      expect(options.staleTime).toBe(Infinity);
      expect(options.gcTime).toBe(TIER_2_GC_TIME);
      expect(options.refetchOnWindowFocus).toBe(false);
      expect(options.meta).toEqual({ persist: true });

      expect(api.showQueryOptions('').enabled).toBe(false);
      expect(api.showQueryOptions('   ').enabled).toBe(false);
      expect(api.showQueryOptions(undefined).enabled).toBe(false);

      queryClient.setDefaultOptions({ queries: { retry: 3 } });
      const retry = options.retry as (failureCount: number, error: Error) => boolean;
      expect(retry(0, new HttpErrorResponse({ status: 404 }) as unknown as Error)).toBe(false);
      expect(retry(0, new HttpErrorResponse({ status: 500 }) as unknown as Error)).toBe(true);
    });

    it('clears cached Show detail entries in clearShowDetailCache', () => {
      queryClient.setQueryData(queryKeys.show('test-show'), mockShow);

      service.clearShowDetailCache();

      expect(queryClient.getQueryData(queryKeys.show('test-show'))).toBeUndefined();
    });

    it('persists Trakt Show detail in IndexedDB and restores it with 14-day gcTime on reboot', async () => {
      const dbName = `${QUERY_CACHE_DB_NAME}-show-service-${crypto.randomUUID()}`;
      try {
        TestBed.resetTestingModule();
        const firstClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const firstPersister = createIndexedDbPersister({ dbName });
        TestBed.configureTestingModule({
          providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            { provide: QUERY_PERSISTER, useValue: firstPersister },
            provideTanStackQuery(
              () => firstClient,
              withPersistQueryClient(() => inject(QueryPersistenceService).createPersistOptions()),
            ),
          ],
        });

        const firstPersistence = TestBed.inject(QueryPersistenceService);
        await firstPersistence.whenRestored();
        const firstApi = TestBed.inject(ShowApiService);
        const firstHttp = TestBed.inject(HttpTestingController);

        const fetchPromise = firstClient.query(firstApi.showQueryOptions('test-show'));
        await Promise.resolve();
        firstHttp.expectOne('https://api.trakt.tv/shows/test-show').flush(mockShow);
        expect(await fetchPromise).toEqual(mockShow);
        firstHttp.verify();

        const saved = await firstPersister.restoreClient();
        expect(saved?.clientState.queries.map((query) => query.queryKey)).toEqual([
          queryKeys.show('test-show'),
        ]);

        TestBed.resetTestingModule();
        const secondClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const secondPersister = createIndexedDbPersister({ dbName });
        TestBed.configureTestingModule({
          providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            { provide: QUERY_PERSISTER, useValue: secondPersister },
            provideTanStackQuery(
              () => secondClient,
              withPersistQueryClient(() => inject(QueryPersistenceService).createPersistOptions()),
            ),
          ],
        });

        const secondPersistence = TestBed.inject(QueryPersistenceService);
        await secondPersistence.whenRestored();
        const restoredQuery = secondClient
          .getQueryCache()
          .find({ queryKey: queryKeys.show('test-show') });

        expect(restoredQuery?.state.data).toEqual(mockShow);
        expect(restoredQuery?.gcTime).toBe(TIER_2_GC_TIME);
        expect(restoredQuery?.state.isInvalidated).toBe(false);
      } finally {
        await deleteIndexedDb(dbName);
      }
    });
  });

  it('warms the translations of a searched page before it resolves', async () => {
    const promise = api.fetchSearchForShows('test', 1, 10);
    await Promise.resolve();
    httpMock
      .expectOne((request) => request.url.includes('/search/show?query=test&page=1&limit=10'))
      .flush([{ score: 1, type: 'show', show: mockShow }]);

    await promise;

    expect(translationServiceMock.ensureShowsTranslations).toHaveBeenCalledWith([mockShow]);
  });

  it('fetches cast people for a show', async () => {
    const promise = api.fetchShowPeople(mockShow.ids.trakt);
    await Promise.resolve();
    httpMock
      .expectOne((request) => request.url.includes(`/shows/${mockShow.ids.trakt}/people`))
      .flush({
        cast: [
          {
            person: {
              ids: {
                slug: 'chloe-van-landschoot-7b945d92-1b09-47d3-b5dd-64d194700ca1',
                tmdb: 1234,
              },
            },
          },
        ],
      });

    const people = await promise;
    expect(people.cast?.[0].person.ids.tmdb).toBe(1234);
    expect(people.cast?.[0].person.ids.slug).toBe(
      'chloe-van-landschoot-7b945d92-1b09-47d3-b5dd-64d194700ca1',
    );
  });

  describe('query options and tiers', () => {
    it('configures Tier 1 persistence options for watched, hidden, and progress overview queries', () => {
      for (const options of [
        api.showsWatchedQueryOptions(),
        api.showsHiddenQueryOptions(),
        api.showsProgressOverviewQueryOptions(),
      ]) {
        expect(options.staleTime).toBe(Infinity);
        expect(options.gcTime).toBe(Infinity);
        expect(options.refetchOnWindowFocus).toBe(false);
        expect(options.meta).toEqual({ persist: true });
      }
    });

    it('configures Tier 2 persistence options for per-Show detail progress', () => {
      const enabled = api.showProgressQueryOptions(mockShow.ids.trakt);
      expect(enabled.queryKey).toEqual(queryKeys.showProgress(mockShow.ids.trakt));
      expect(enabled.enabled).toBe(true);
      expect(enabled.staleTime).toBe(Infinity);
      expect(enabled.gcTime).toBe(TIER_2_GC_TIME);
      expect(enabled.refetchOnWindowFocus).toBe(false);
      expect(enabled.meta).toEqual({ persist: true });

      const disabled = api.showProgressQueryOptions(undefined);
      expect(disabled.enabled).toBe(false);
    });
  });

  describe('syncing into QueryClient without localStorage writes', () => {
    it('pages watched shows into QueryClient and never writes them to localStorage', async () => {
      const watched = [makeWatched(mockShow)];
      expect(service.hasShowsWatchedCache()).toBe(false);

      const promise = service.syncShowsWatched();
      await Promise.resolve();

      httpMock
        .expectOne(
          (request) =>
            request.url.includes('/sync/watched/shows') && request.url.includes('page=1'),
        )
        .flush(watched);
      await Promise.resolve();
      httpMock
        .expectOne(
          (request) =>
            request.url.includes('/sync/watched/shows') && request.url.includes('page=2'),
        )
        .flush([]);

      const result = await promise;

      expect(result).toEqual(watched);
      expect(service.hasShowsWatchedCache()).toBe(true);
      expect(service.showsWatched()).toEqual(watched);
      expect(queryClient.getQueryData(queryKeys.showsWatched())).toEqual(watched);
      expect(localStorage.getItem('showsWatched')).toBeNull();
    });

    it('pages hidden shows into QueryClient and never writes them to localStorage', async () => {
      const hidden = [makeHidden(mockShow)];
      expect(service.hasShowsHiddenCache()).toBe(false);

      const promise = service.syncShowsHidden();
      await Promise.resolve();

      httpMock
        .expectOne(
          (request) =>
            request.url.includes('/users/hidden/progress_watched') &&
            request.url.includes('page=1'),
        )
        .flush(hidden);
      await Promise.resolve();
      httpMock
        .expectOne(
          (request) =>
            request.url.includes('/users/hidden/progress_watched') &&
            request.url.includes('page=2'),
        )
        .flush([]);

      const result = await promise;

      expect(result).toEqual(hidden);
      expect(service.hasShowsHiddenCache()).toBe(true);
      expect(service.showsHidden()).toEqual(hidden);
      expect(service.isHidden(mockShow)).toBe(true);
      expect(localStorage.getItem('showHidden')).toBeNull();
    });

    it('stores bulk progress overview separately without merging seasons and invalidates changed detail queries', async () => {
      const unchangedShow = makeShow(2, 'Unchanged');
      const changedDetail = makeDetail({ completed: 5 });
      const unchangedDetail = makeDetail({ completed: 3, aired: 8 });
      queryClient.setQueryData(queryKeys.showProgress(mockShow.ids.trakt), changedDetail);
      queryClient.setQueryData(queryKeys.showProgress(unchangedShow.ids.trakt), unchangedDetail);

      const promise = service.syncShowsProgress();
      await Promise.resolve();

      httpMock
        .expectOne(
          (request) =>
            request.url.includes('/sync/progress/watched') && request.url.includes('page=1'),
        )
        .flush([
          {
            show: mockShow,
            progress: makeCompact({
              completed: 6,
              next_episode: {
                ids: { trakt: 30, tmdb: 30, imdb: 'tt30', tvdb: 30, tvrage: 30 },
                season: 1,
                number: 3,
                title: 'Ep 3',
              },
            }),
          },
          {
            show: unchangedShow,
            progress: makeCompact({ completed: 3, aired: 8 }),
          },
        ]);
      await Promise.resolve();
      httpMock
        .expectOne(
          (request) =>
            request.url.includes('/sync/progress/watched') && request.url.includes('page=2'),
        )
        .flush([]);

      await promise;

      const overview = queryClient.getQueryData<ShowsProgressOverviewMap>(
        queryKeys.showsProgressOverview(),
      );
      expect(overview?.[String(mockShow.ids.trakt)]?.completed).toBe(6);
      expect('seasons' in (overview?.[String(mockShow.ids.trakt)] ?? {})).toBe(false);
      expect(
        queryClient.getQueryState(queryKeys.showProgress(mockShow.ids.trakt))?.isInvalidated,
      ).toBe(true);
      expect(
        queryClient.getQueryState(queryKeys.showProgress(unchangedShow.ids.trakt))?.isInvalidated,
      ).toBe(false);
      expect(localStorage.getItem('showsProgress')).toBeNull();
      expect(localStorage.getItem('showsProgressOverview')).toBeNull();
    });

    it('fetches per-Show detailed progress into its own Tier 2 query and updates overview on force refresh', async () => {
      queryClient.setQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview(), {
        [String(mockShow.ids.trakt)]: makeCompact({ completed: 5 }),
      });

      const firstPromise = service.syncShowProgress(mockShow.ids.trakt);
      await Promise.resolve();
      const detail = makeDetail({ completed: 5 });
      httpMock
        .expectOne(`https://api.trakt.tv/shows/${mockShow.ids.trakt}/progress/watched`)
        .flush(detail);

      expect(await firstPromise).toEqual(detail);
      expect(service.getCachedShowProgress(mockShow.ids.trakt)).toEqual(detail);

      expect(await service.syncShowProgress(mockShow.ids.trakt)).toEqual(detail);
      httpMock.expectNone(`https://api.trakt.tv/shows/${mockShow.ids.trakt}/progress/watched`);

      const refreshedDetail = makeDetail({ completed: 6 });
      const forcePromise = service.syncShowProgress(mockShow.ids.trakt, { force: true });
      await Promise.resolve();
      httpMock
        .expectOne(`https://api.trakt.tv/shows/${mockShow.ids.trakt}/progress/watched`)
        .flush(refreshedDetail);

      expect(await forcePromise).toEqual(refreshedDetail);
      expect(service.getShowProgressOverview(mockShow.ids.trakt)?.completed).toBe(6);
      expect('seasons' in (service.getShowProgressOverview(mockShow.ids.trakt) ?? {})).toBe(false);
    });
  });

  describe('optimistic progress mutations across overview and per-Show detail', () => {
    it('marks an episode seen immutably in both overview and cached per-Show detail', () => {
      const originalOverview = makeCompact({ aired: 10, completed: 5 });
      const originalDetail = makeDetail({ aired: 10, completed: 5 });
      queryClient.setQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview(), {
        [String(mockShow.ids.trakt)]: originalOverview,
      });
      queryClient.setQueryData(queryKeys.showProgress(mockShow.ids.trakt), originalDetail);

      const advanced = service.markEpisodeSeen(mockShow, {
        ids: { trakt: 20 },
        season: 1,
        number: 2,
        title: 'Ep 2',
      } as Episode);

      expect(advanced).toBe(true);

      const updatedOverview = service.getShowProgressOverview(mockShow.ids.trakt);
      const updatedDetail = service.getCachedShowProgress(mockShow.ids.trakt);

      expect(updatedOverview).not.toBe(originalOverview);
      expect(originalOverview.completed).toBe(5);
      expect(updatedOverview?.completed).toBe(6);
      expect(updatedOverview?.next_episode).toMatchObject({
        ids: { trakt: 0 },
        season: 1,
        number: 3,
      });

      expect(updatedDetail).not.toBe(originalDetail);
      expect(updatedDetail?.seasons?.[0]).not.toBe(originalDetail.seasons?.[0]);
      expect(updatedDetail?.seasons?.[0].episodes[1]).not.toBe(
        originalDetail.seasons?.[0].episodes[1],
      );
      expect(originalDetail.completed).toBe(5);
      expect(originalDetail.seasons?.[0].episodes[1].completed).toBe(false);
      expect(updatedDetail?.completed).toBe(6);
      expect(updatedDetail?.seasons?.[0].completed).toBe(6);
      expect(updatedDetail?.seasons?.[0].episodes[1].completed).toBe(true);
      expect(updatedDetail?.next_episode).toMatchObject({
        ids: { trakt: 0 },
        season: 1,
        number: 3,
      });
    });

    it('returns false without creating cache entries when no progress record exists', () => {
      expect(
        service.markEpisodeSeen(mockShow, {
          ids: { trakt: 1 },
          season: 1,
          number: 1,
          title: 'Pilot',
        } as Episode),
      ).toBe(false);
      expect(service.getShowProgressOverview(mockShow.ids.trakt)).toBeUndefined();
      expect(service.getCachedShowProgress(mockShow.ids.trakt)).toBeUndefined();
    });

    it('unmarks an episode seen immutably in both overview and cached per-Show detail', () => {
      const watchedEpisode: Episode = {
        ids: { trakt: 20 },
        season: 1,
        number: 2,
        title: 'Ep 2',
      };
      const originalOverview = makeCompact({
        aired: 10,
        completed: 6,
        next_episode: { ids: { trakt: 0 }, season: 1, number: 3, title: null },
      });
      const originalDetail = makeDetail({
        aired: 10,
        completed: 6,
        next_episode: { ids: { trakt: 0 }, season: 1, number: 3, title: null },
        seasons: [
          {
            number: 1,
            aired: 10,
            completed: 6,
            title: 'Season 1',
            episodes: [{ number: 2, completed: true, last_watched_at: '2026-01-02T00:00:00.000Z' }],
          },
        ],
      });
      queryClient.setQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview(), {
        [String(mockShow.ids.trakt)]: originalOverview,
      });
      queryClient.setQueryData(queryKeys.showProgress(mockShow.ids.trakt), originalDetail);

      service.unmarkEpisodeSeen(mockShow, watchedEpisode);

      const updatedOverview = service.getShowProgressOverview(mockShow.ids.trakt);
      const updatedDetail = service.getCachedShowProgress(mockShow.ids.trakt);
      expect(originalOverview.completed).toBe(6);
      expect(originalDetail.seasons?.[0].episodes[0].completed).toBe(true);
      expect(updatedOverview?.completed).toBe(5);
      expect(updatedOverview?.next_episode).toEqual(watchedEpisode);
      expect(updatedDetail?.completed).toBe(5);
      expect(updatedDetail?.next_episode).toEqual(watchedEpisode);
      expect(updatedDetail?.seasons?.[0].completed).toBe(5);
      expect(updatedDetail?.seasons?.[0].episodes[0].completed).toBe(false);
    });

    it('updates and clears next_episode across both overview and cached per-Show detail', () => {
      const nextEpisode: Episode = { ids: { trakt: 30 }, season: 2, number: 1, title: 'S2E1' };
      queryClient.setQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview(), {
        [String(mockShow.ids.trakt)]: makeCompact(),
      });
      queryClient.setQueryData(queryKeys.showProgress(mockShow.ids.trakt), makeDetail());

      service.setNextEpisode(mockShow, nextEpisode);
      expect(service.getShowProgressOverview(mockShow.ids.trakt)?.next_episode).toEqual(
        nextEpisode,
      );
      expect(service.getCachedShowProgress(mockShow.ids.trakt)?.next_episode).toEqual(nextEpisode);

      service.clearNextEpisode(mockShow);
      expect(service.getShowProgressOverview(mockShow.ids.trakt)?.next_episode).toBeNull();
      expect(service.getCachedShowProgress(mockShow.ids.trakt)?.next_episode).toBeNull();
    });

    it('reconciles missing aired entries on cached per-Show detail without adding seasons to overview', () => {
      queryClient.setQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview(), {
        [String(mockShow.ids.trakt)]: makeCompact({ aired: 1, completed: 0, next_episode: null }),
      });
      queryClient.setQueryData(
        queryKeys.showProgress(mockShow.ids.trakt),
        makeDetail({
          aired: 1,
          completed: 0,
          next_episode: null,
          seasons: [
            {
              number: 1,
              aired: 1,
              completed: 0,
              title: null,
              episodes: [{ number: 1, completed: false, last_watched_at: null }],
            },
          ],
        }),
      );

      service.reconcileAiredEntries({
        [`${mockShow.ids.trakt}-1-2`]: {
          season: 1,
          number: 2,
          first_aired: '2020-01-01T00:00:00.000Z',
        } as never,
      });

      const updatedDetail = service.getCachedShowProgress(mockShow.ids.trakt);
      const updatedOverview = service.getShowProgressOverview(mockShow.ids.trakt);
      expect(updatedDetail?.aired).toBe(2);
      expect(updatedDetail?.seasons?.[0].episodes).toHaveLength(2);
      expect(updatedOverview?.aired).toBe(2);
      expect('seasons' in (updatedOverview ?? {})).toBe(false);
    });
  });

  describe('watched, hidden, favorites, search, and cleanup helpers', () => {
    it('combines watched and watchlist shows and translates titles without mutating cache', () => {
      const watchlisted = makeShow(999, 'Watchlisted');
      service.updateShowsWatched([makeWatched(mockShow)]);
      listServiceMock.watchlist.set([{ show: watchlisted }]);
      showTranslationsMap.set({ [mockShow.ids.trakt]: { title: 'Localized' } });

      expect(service.shows().map((show) => show.ids.trakt)).toEqual([mockShow.ids.trakt, 999]);
      expect(service.showsWatchedTranslated()[0].show.title).toBe('Localized');
      expect(service.showsWatched()[0].show.title).toBe(mockShow.title);
      expect(service.showsTranslated()[0].title).toBe('Localized');
    });

    it('updates, reorders, and removes watched shows immutably without writing to localStorage', () => {
      const show1 = makeShow(1, 'One');
      const show2 = makeShow(2, 'Two');
      service.updateShowsWatched([makeWatched(show1), makeWatched(show2)]);

      expect(service.getShowWatchedIndex(show2)).toBe(1);

      service.moveShowWatchedToFront(1);
      expect(service.showsWatched().map((entry) => entry.show.ids.trakt)).toEqual([2, 1]);

      service.removeShowWatched(show2);
      expect(service.showsWatched().map((entry) => entry.show.ids.trakt)).toEqual([1]);
      expect(localStorage.getItem('showsWatched')).toBeNull();
    });

    it('searches added shows with starts-with matches first', () => {
      const alpha = makeShow(10, 'Alpha Beta');
      const theAlpha = makeShow(20, 'The Alpha');
      service.updateShowsWatched([makeWatched(theAlpha), makeWatched(alpha)]);
      showTranslationsMap.set({ [alpha.ids.trakt]: { title: 'Alpha Localized' } });

      const result = service.searchForAddedShows('alpha');
      expect(result).toHaveLength(2);
      expect(result[0].ids.trakt).toBe(10);
    });

    it('removes a single show progress or orphaned progress entries from both overview and detail caches', () => {
      const activeShow = makeShow(1, 'Active');
      const orphanShow = makeShow(2, 'Orphan');
      queryClient.setQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview(), {
        '1': makeCompact(),
        '2': makeCompact(),
      });
      queryClient.setQueryData(queryKeys.showProgress(1), makeDetail());
      queryClient.setQueryData(queryKeys.showProgress(2), makeDetail());

      service.removeOrphanedProgress([activeShow.ids.trakt]);

      expect(service.getShowProgressOverview(activeShow.ids.trakt)).toBeDefined();
      expect(service.getCachedShowProgress(activeShow.ids.trakt)).toBeDefined();
      expect(service.getShowProgressOverview(orphanShow.ids.trakt)).toBeUndefined();
      expect(service.getCachedShowProgress(orphanShow.ids.trakt)).toBeUndefined();

      service.removeShowProgress(activeShow.ids.trakt);
      expect(service.getShowProgressOverview(activeShow.ids.trakt)).toBeUndefined();
      expect(service.getCachedShowProgress(activeShow.ids.trakt)).toBeUndefined();
    });

    it('clears all ShowService query caches via clearCache', () => {
      service.updateShowsWatched([makeWatched(mockShow)]);
      service.updateShowsHidden([makeHidden(mockShow)]);
      queryClient.setQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview(), {
        [String(mockShow.ids.trakt)]: makeCompact(),
      });
      queryClient.setQueryData(queryKeys.showProgress(mockShow.ids.trakt), makeDetail());

      service.clearCache();

      expect(service.hasShowsWatchedCache()).toBe(false);
      expect(service.hasShowsHiddenCache()).toBe(false);
      expect(service.hasShowsProgressOverviewCache()).toBe(false);
      expect(service.getCachedShowProgress(mockShow.ids.trakt)).toBeUndefined();
    });

    it('persists local-only favorites directly to localStorage', () => {
      service.favorites.signal.set([1, 2]);
      service.addFavorite(mockShow);
      expect(service.isFavorite(mockShow)).toBe(true);
      expect(JSON.parse(localStorage.getItem(LocalStorage.FAVORITES) ?? '[]')).toEqual([
        1,
        2,
        mockShow.ids.trakt,
      ]);

      service.removeFavorite(mockShow);
      expect(service.isFavorite(mockShow)).toBe(false);
      expect(JSON.parse(localStorage.getItem(LocalStorage.FAVORITES) ?? '[]')).toEqual([1, 2]);
    });

    it('hydrates favorites from localStorage and falls back to empty array on malformed JSON', () => {
      const createFreshService = (): ShowService => {
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({
          providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            provideTanStackQuery(
              () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
            ),
            { provide: ListService, useValue: listServiceMock },
            { provide: TranslationService, useValue: translationServiceMock },
          ],
        });
        return TestBed.inject(ShowService);
      };

      localStorage.setItem(LocalStorage.FAVORITES, JSON.stringify([mockShow.ids.trakt]));
      expect(createFreshService().isFavorite(mockShow)).toBe(true);

      localStorage.setItem(LocalStorage.FAVORITES, '{broken-json');
      expect(createFreshService().favorites.signal()).toEqual([]);
    });
  });

  describe('trakt discovery and detail requests', () => {
    it('requests search page and limit and warms translations', async () => {
      const promise = api.fetchSearchForShows('from', 2, 20);
      await Promise.resolve();

      const request = httpMock.expectOne((r) =>
        r.url.includes('/search/show?query=from&page=2&limit=20'),
      );
      request.flush([{ score: 1, type: 'show', show: mockShow }]);

      const shows = await promise;
      expect(shows).toHaveLength(1);
      expect(translationServiceMock.ensureShowsTranslations).toHaveBeenCalledWith([mockShow]);
    });

    it('requests page and limit for discovery show endpoints and warms translations', async () => {
      const watchedPromise = api.fetchWatchedShows('weekly', 2, 20);
      await Promise.resolve();
      httpMock.expectOne('https://api.trakt.tv/shows/watched/weekly?page=2&limit=20').flush([
        {
          watcher_count: 100,
          play_count: 200,
          collected_count: 0,
          collector_count: 0,
          show: mockShow,
        },
      ]);
      expect(await watchedPromise).toHaveLength(1);

      const anticipatedPromise = api.fetchAnticipatedShows(3, 20);
      await Promise.resolve();
      httpMock
        .expectOne('https://api.trakt.tv/shows/anticipated?page=3&limit=20&extended=full')
        .flush([{ list_count: 50, show: mockShow }]);
      expect(await anticipatedPromise).toHaveLength(1);

      const trendingPromise = api.fetchTrendingShows(2, 20);
      await Promise.resolve();
      httpMock
        .expectOne('https://api.trakt.tv/shows/trending?page=2&limit=20')
        .flush([{ watchers: 25, show: mockShow }]);
      expect(await trendingPromise).toHaveLength(1);

      const popularPromise = api.fetchPopularShows(4, 20);
      await Promise.resolve();
      httpMock.expectOne('https://api.trakt.tv/shows/popular?page=4&limit=20').flush([mockShow]);
      expect(await popularPromise).toHaveLength(1);

      const recommendedPromise = api.fetchRecommendedShows(2, 20);
      await Promise.resolve();
      httpMock
        .expectOne('https://api.trakt.tv/shows/recommended?page=2&limit=20')
        .flush([{ user_count: 12, show: mockShow }]);
      expect(await recommendedPromise).toHaveLength(1);

      const playedPromise = api.fetchPlayedShows('weekly', 5, 20);
      await Promise.resolve();
      httpMock.expectOne('https://api.trakt.tv/shows/played/weekly?page=5&limit=20').flush([
        {
          watcher_count: 10,
          play_count: 90,
          collected_count: 0,
          collector_count: 0,
          show: mockShow,
        },
      ]);
      expect(await playedPromise).toHaveLength(1);

      expect(translationServiceMock.ensureShowsTranslations).toHaveBeenCalledTimes(6);
      expect(translationServiceMock.ensureShowsTranslations).toHaveBeenCalledWith([mockShow]);
    });

    it('warms show translation before fetchShow resolves', async () => {
      const promise = service.fetchShow('test-show');
      await Promise.resolve();
      httpMock.expectOne('https://api.trakt.tv/shows/test-show').flush(mockShow);

      expect(await promise).toEqual(mockShow);
      expect(translationServiceMock.ensureShowsTranslations).toHaveBeenCalledWith([mockShow]);
    });

    it('fetches cast people for a show', async () => {
      const promise = api.fetchShowPeople(mockShow.ids.trakt);
      await Promise.resolve();
      httpMock
        .expectOne(`https://api.trakt.tv/shows/${mockShow.ids.trakt}/people`)
        .flush({ cast: [{ person: { ids: { slug: 'actor-slug', tmdb: 1234 } } }] });

      const people = await promise;
      expect(people.cast?.[0].person.ids).toEqual({ slug: 'actor-slug', tmdb: 1234 });
    });
  });

  describe('IndexedDB persistence round-trip', () => {
    let dbName: string;

    beforeEach(() => {
      dbName = `${QUERY_CACHE_DB_NAME}-show-service-test-${crypto.randomUUID()}`;
    });

    afterEach(async () => {
      await deleteIndexedDb(dbName);
    });

    it('persists watched, hidden, overview, and per-Show progress into IndexedDB and restores them cleanly', async () => {
      TestBed.resetTestingModule();
      const firstClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const firstPersister = createIndexedDbPersister({ dbName });

      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: QUERY_PERSISTER, useValue: firstPersister },
          provideTanStackQuery(
            () => firstClient,
            withPersistQueryClient(() => inject(QueryPersistenceService).createPersistOptions()),
          ),
          { provide: ListService, useValue: listServiceMock },
          { provide: TranslationService, useValue: translationServiceMock },
        ],
      });

      const firstPersistence = TestBed.inject(QueryPersistenceService);
      await firstPersistence.whenRestored();
      const firstShowService = TestBed.inject(ShowService);

      firstShowService.updateShowsWatched([makeWatched(mockShow)]);
      firstShowService.updateShowsHidden([makeHidden(mockShow)]);
      firstClient.setQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview(), {
        [String(mockShow.ids.trakt)]: makeCompact({ completed: 4 }),
      });
      firstClient.setQueryData(
        queryKeys.showProgress(mockShow.ids.trakt),
        makeDetail({ completed: 4 }),
      );

      await vi.waitFor(async () => {
        const snapshot = await firstPersister.restoreClient();
        expect(snapshot?.clientState.queries).toHaveLength(4);
      });

      TestBed.resetTestingModule();
      const secondClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const secondPersister = createIndexedDbPersister({ dbName });

      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: QUERY_PERSISTER, useValue: secondPersister },
          provideTanStackQuery(
            () => secondClient,
            withPersistQueryClient(() => inject(QueryPersistenceService).createPersistOptions()),
          ),
          { provide: ListService, useValue: listServiceMock },
          { provide: TranslationService, useValue: translationServiceMock },
        ],
      });

      const secondPersistence = TestBed.inject(QueryPersistenceService);
      await secondPersistence.whenRestored();
      const secondShowService = TestBed.inject(ShowService);

      expect(secondShowService.showsWatched()).toEqual([makeWatched(mockShow)]);
      expect(secondShowService.showsHidden()).toEqual([makeHidden(mockShow)]);
      expect(secondShowService.getShowProgressOverview(mockShow.ids.trakt)?.completed).toBe(4);
      expect(secondShowService.getCachedShowProgress(mockShow.ids.trakt)?.seasons).toHaveLength(1);
    });
  });
});
