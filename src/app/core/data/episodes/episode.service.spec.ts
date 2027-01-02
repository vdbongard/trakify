import { inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { withPersistQueryClient } from '@tanstack/angular-query-persist-client';
import { firstValueFrom } from 'rxjs';
import { EpisodeService } from './episode.service';
import { EpisodeApiService } from './episode.api.service';
import { ShowProgressCacheService } from '@core/data/show-progress/show-progress-cache.service';
import { TranslationService } from '@core/data/translations/translation.service';
import { SeasonApiService } from './season.api.service';
import { ListService } from '@core/data/lists/list.service';
import { ConfigService } from '@core/config/config.service';
import { QueryPersistenceService } from '@core/query/query-persistence.service';
import { QUERY_CACHE_DB_NAME, TIER_2_GC_TIME } from '@constants';
import { createIndexedDbPersister, QUERY_PERSISTER } from '@core/query/query-persistence';
import { queryKeys } from '@core/query/query-keys';
import { deleteIndexedDb } from '@shared/mocks/indexed-db';
import { mockShow } from '@shared/mocks/mockShow';
import { resetRateLimit } from '@core/http/rate-limit';
import { LanguageShort } from '@type/Config';
import type { Episode, EpisodeFull, SeasonProgress } from '@type/trakt/episode';
import type { ShowProgress } from '@type/trakt/progress';

describe('EpisodeService', () => {
  let service: EpisodeService;
  let api: EpisodeApiService;
  let httpTesting: HttpTestingController;
  let queryClient: QueryClient;
  let translationService: TranslationService;
  let listService: ListService;
  let configService: ConfigService;
  let seasonApi: SeasonApiService;

  const showId = mockShow.ids.trakt;
  const episodeId = `${showId}-1-1`;
  const episodeId2 = `${showId}-1-2`;
  const otherShowId = 999;

  const episodeFull: EpisodeFull = {
    ids: {
      trakt: 101,
      tmdb: 101,
      tvdb: 101,
      imdb: 'tt101',
    },
    number: 1,
    season: 1,
    title: 'Episode 1',
    first_aired: '2020-01-01T00:00:00.000Z',
    translations: [],
  };

  const episode2Full: EpisodeFull = {
    ...episodeFull,
    ids: { ...episodeFull.ids, trakt: 102, tmdb: 102, tvdb: 102, imdb: 'tt102' },
    number: 2,
    title: 'Episode 2',
    first_aired: '2020-01-02T00:00:00.000Z',
  };

  beforeEach(() => {
    localStorage.clear();
    resetRateLimit();
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
      ],
    });

    service = TestBed.inject(EpisodeService);
    api = TestBed.inject(EpisodeApiService);
    httpTesting = TestBed.inject(HttpTestingController);
    translationService = TestBed.inject(TranslationService);
    listService = TestBed.inject(ListService);
    configService = TestBed.inject(ConfigService);
    seasonApi = TestBed.inject(SeasonApiService);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('episodeQueryOptions', () => {
    it('configures Tier 2 persistence for visited Episodes and fetches without writing localStorage', async () => {
      const options = api.episodeQueryOptions(showId, 1, 2);

      expect(options.queryKey).toEqual(queryKeys.episode(showId, 1, 2));
      expect(options.enabled).toBe(true);
      expect(options.staleTime).toBe(Infinity);
      expect(options.gcTime).toBe(TIER_2_GC_TIME);
      expect(options.refetchOnWindowFocus).toBe(false);
      expect(options.meta).toEqual({ persist: true });

      const promise = queryClient.query(options);
      await Promise.resolve();
      const request = httpTesting.expectOne(
        `https://api.trakt.tv/shows/${showId}/seasons/1/episodes/2?extended=full`,
      );
      request.flush({ ...episode2Full, extraField: 'stripped' });

      const result = await promise;
      expect(result).toEqual(episode2Full);
      expect(queryClient.getQueryData(queryKeys.episode(showId, 1, 2))).toEqual(episode2Full);
      expect(localStorage.getItem('showsEpisodes')).toBeNull();
    });

    it('configures Tier 1 persistence for Watchlist S1E1 Episodes', () => {
      listService.updateWatchlist([
        {
          id: showId,
          listed_at: '2026-01-01T00:00:00.000Z',
          notes: null,
          type: 'show',
          show: mockShow,
        },
      ]);

      const pilotOptions = api.episodeQueryOptions(showId, 1, 1);
      const secondOptions = api.episodeQueryOptions(showId, 1, 2);

      expect(pilotOptions.gcTime).toBe(Infinity);
      expect(pilotOptions.meta).toEqual({ persist: true, tier: 1 });
      expect(secondOptions.gcTime).toBe(TIER_2_GC_TIME);
      expect(secondOptions.meta).toEqual({ persist: true });
    });

    it('preserves Tier 1 metadata on an already-cached Watchlist S1E1 query', () => {
      queryClient.setQueryData(queryKeys.episode(showId, 1, 1), episodeFull);
      const query = queryClient.getQueryCache().find({ queryKey: queryKeys.episode(showId, 1, 1) });
      query?.setOptions({ ...query.options, gcTime: Infinity, meta: { persist: true, tier: 1 } });

      const options = api.episodeQueryOptions(showId, 1, 1);

      expect(options.gcTime).toBe(Infinity);
      expect(options.meta).toEqual({ persist: true, tier: 1 });
    });

    it('warms Episode translation during queryFn while storing raw untranslated Episode data', async () => {
      configService.setLanguage(LanguageShort.DE_DE);

      const promise = queryClient.query(api.episodeQueryOptions(showId, 1, 2));
      await Promise.resolve();
      const episodeRequest = httpTesting.expectOne(
        `https://api.trakt.tv/shows/${showId}/seasons/1/episodes/2?extended=full`,
      );
      const translationRequest = httpTesting.expectOne(
        `https://api.trakt.tv/shows/${showId}/seasons/1/episodes/2/translations/de`,
      );
      episodeRequest.flush(episode2Full);
      translationRequest.flush([{ title: 'Folge 2' }]);

      const raw = await promise;
      expect(raw.title).toBe('Episode 2');
      expect(service.translateEpisode(mockShow, raw)?.title).toBe('Folge 2');

      configService.setLanguage(LanguageShort.EN_US);
      expect(service.translateEpisode(mockShow, raw)?.title).toBe('Episode 2');
    });

    it('disables the query when ids or numbers are missing or NaN and does not retry 404s', () => {
      expect(api.episodeQueryOptions(undefined, 1, 1).enabled).toBe(false);
      expect(api.episodeQueryOptions(showId, Number.NaN, 1).enabled).toBe(false);
      expect(api.episodeQueryOptions(showId, 1, Number.NaN).enabled).toBe(false);

      queryClient.setDefaultOptions({ queries: { retry: 3 } });
      const options = api.episodeQueryOptions(showId, 1, 1);
      const retry = options.retry as (failureCount: number, error: Error) => boolean;
      expect(retry(0, new HttpErrorResponse({ status: 404 }) as unknown as Error)).toBe(false);
      expect(retry(0, new HttpErrorResponse({ status: 500 }) as unknown as Error)).toBe(true);
    });
  });

  describe('syncEpisode', () => {
    it('fetches and caches an Episode with Tier 1 retention when requested and skips subsequent calls', async () => {
      const firstSync = service.syncEpisode(showId, 1, 1, { tier: 1 });
      await Promise.resolve();
      httpTesting
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/1?extended=full`)
        .flush(episodeFull);
      await firstSync;

      const query = queryClient.getQueryCache().find({ queryKey: queryKeys.episode(showId, 1, 1) });
      expect(query?.state.data).toEqual(episodeFull);
      expect(query?.gcTime).toBe(Infinity);
      expect(query?.meta).toEqual({ persist: true, tier: 1 });
      expect(localStorage.getItem('showsEpisodes')).toBeNull();

      await service.syncEpisode(showId, 1, 1, { tier: 1 });
      httpTesting.expectNone(
        `https://api.trakt.tv/shows/${showId}/seasons/1/episodes/1?extended=full`,
      );
    });

    it('promotes an already-cached Tier 2 S1E1 Episode to Tier 1 without refetching', async () => {
      const visitedFetch = queryClient.query(api.episodeQueryOptions(showId, 1, 1));
      await Promise.resolve();
      httpTesting
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/1?extended=full`)
        .flush(episodeFull);
      await visitedFetch;

      const before = queryClient
        .getQueryCache()
        .find({ queryKey: queryKeys.episode(showId, 1, 1) });
      expect(before?.gcTime).toBe(TIER_2_GC_TIME);

      await service.syncEpisode(showId, 1, 1, { tier: 1 });
      httpTesting.expectNone(
        `https://api.trakt.tv/shows/${showId}/seasons/1/episodes/1?extended=full`,
      );

      const after = queryClient.getQueryCache().find({ queryKey: queryKeys.episode(showId, 1, 1) });
      expect(after?.gcTime).toBe(Infinity);
      expect(after?.meta).toEqual({ persist: true, tier: 1 });
    });

    it('refetches when force is true', async () => {
      queryClient.setQueryData(queryKeys.episode(showId, 1, 1), episodeFull);

      const forceSync = service.syncEpisode(showId, 1, 1, { force: true, tier: 1 });
      await Promise.resolve();
      const updated = { ...episodeFull, title: 'Updated Pilot' };
      httpTesting
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/1?extended=full`)
        .flush(updated);
      await forceSync;

      expect(queryClient.getQueryData(queryKeys.episode(showId, 1, 1))).toEqual(updated);
    });

    it('tolerates 404 responses without throwing (ADR 0003)', async () => {
      const syncPromise = service.syncEpisode(showId, 1, 1, { tier: 1 });
      await Promise.resolve();
      httpTesting
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/1?extended=full`)
        .flush('Not Found', { status: 404, statusText: 'Not Found' });

      await expect(syncPromise).resolves.toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.episode(showId, 1, 1))).toBeUndefined();
    });

    it('propagates non-404 errors so Sync counts them as failures', async () => {
      const syncPromise = service.syncEpisode(showId, 1, 1, { tier: 1 });
      await Promise.resolve();
      httpTesting
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/1?extended=full`)
        .flush('Server Error', { status: 500, statusText: 'Server Error' });

      await expect(syncPromise).rejects.toMatchObject({ status: 500 });
    });
  });

  describe('fetchEpisode', () => {
    it('returns cached episode with applied translation without refetching', async () => {
      configService.setLanguage(LanguageShort.DE_DE);
      queryClient.setQueryData(queryKeys.episode(showId, 1, 1), episodeFull);
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE'), {
        title: 'Localized title',
      });

      const result = await service.fetchEpisode(mockShow, 1, 1);

      expect(result?.title).toBe('Localized title');
      httpTesting.expectNone(
        `https://api.trakt.tv/shows/${showId}/seasons/1/episodes/1?extended=full`,
      );
    });

    it('fetches and caches a missing episode and its translation', async () => {
      configService.setLanguage(LanguageShort.DE_DE);

      const fetchPromise = service.fetchEpisode(mockShow, 1, 1);
      await Promise.resolve();
      httpTesting
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/1?extended=full`)
        .flush(episodeFull);
      httpTesting
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/1/translations/de`)
        .flush([{ title: 'Fetched title' }]);

      const result = await fetchPromise;

      expect(result?.title).toBe('Fetched title');
      expect(queryClient.getQueryData(queryKeys.episode(showId, 1, 1))).toEqual(episodeFull);
    });

    it('refetches episode and translation when force is true', async () => {
      configService.setLanguage(LanguageShort.DE_DE);
      queryClient.setQueryData(queryKeys.episode(showId, 1, 1), episodeFull);
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE'), {
        title: 'Old title',
      });

      const fetchPromise = service.fetchEpisode(mockShow, 1, 1, { force: true });
      await Promise.resolve();
      httpTesting
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/1?extended=full`)
        .flush({ ...episodeFull, title: 'Refreshed' });
      httpTesting
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/1/translations/de`)
        .flush([{ title: 'Neuer Titel' }]);

      const result = await fetchPromise;
      expect(result?.title).toBe('Neuer Titel');
    });

    it('returns null on 404 responses', async () => {
      const fetchPromise = service.fetchEpisode(mockShow, 1, 1);
      await Promise.resolve();
      httpTesting
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/1?extended=full`)
        .flush('Not Found', { status: 404, statusText: 'Not Found' });

      await expect(fetchPromise).resolves.toBeNull();
    });
  });

  describe('reactive cache signals and eviction', () => {
    it('reactively computes translated episodes from QueryClient without localStorage', () => {
      configService.setLanguage(LanguageShort.DE_DE);
      expect(service.episodes()).toEqual({});

      queryClient.setQueryData(queryKeys.episode(showId, 1, 1), episodeFull);
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE'), {
        title: 'Localized',
      });

      expect(service.episodes()[episodeId]?.title).toBe('Localized');

      configService.setLanguage(LanguageShort.EN_US);
      expect(service.episodes()[episodeId]?.title).toBe('Episode 1');
    });

    it('removes only matching show episodes in removeShowsEpisodes', () => {
      queryClient.setQueryData(queryKeys.episode(showId, 1, 1), episodeFull);
      queryClient.setQueryData(queryKeys.episode(showId, 1, 2), episode2Full);
      queryClient.setQueryData(queryKeys.episode(otherShowId, 1, 1), episodeFull);

      service.removeShowsEpisodes(mockShow);

      expect(queryClient.getQueryData(queryKeys.episode(showId, 1, 1))).toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.episode(showId, 1, 2))).toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.episode(otherShowId, 1, 1))).toEqual(episodeFull);
      expect(localStorage.getItem('showsEpisodes')).toBeNull();
    });

    it('prunes orphaned Tier 1 episodes, downgrades watched ones to Tier 2, and leaves Tier 2 untouched', async () => {
      const watchedRemovedFromWatchlist = 10;
      const completelyRemovedFromLibrary = 20;
      const stillOnWatchlist = 30;
      const browsedShow = 40;

      const syncs = [
        service.syncEpisode(watchedRemovedFromWatchlist, 1, 1, { tier: 1 }),
        service.syncEpisode(completelyRemovedFromLibrary, 1, 1, { tier: 1 }),
        service.syncEpisode(stillOnWatchlist, 1, 1, { tier: 1 }),
        service.syncEpisode(browsedShow, 1, 2),
      ];
      await Promise.resolve();
      httpTesting
        .expectOne(
          `https://api.trakt.tv/shows/${watchedRemovedFromWatchlist}/seasons/1/episodes/1?extended=full`,
        )
        .flush(episodeFull);
      httpTesting
        .expectOne(
          `https://api.trakt.tv/shows/${completelyRemovedFromLibrary}/seasons/1/episodes/1?extended=full`,
        )
        .flush(episodeFull);
      httpTesting
        .expectOne(
          `https://api.trakt.tv/shows/${stillOnWatchlist}/seasons/1/episodes/1?extended=full`,
        )
        .flush(episodeFull);
      httpTesting
        .expectOne(`https://api.trakt.tv/shows/${browsedShow}/seasons/1/episodes/2?extended=full`)
        .flush(episode2Full);
      await Promise.all(syncs);

      service.removeOrphanedEpisodes(
        [watchedRemovedFromWatchlist, stillOnWatchlist],
        [stillOnWatchlist],
      );

      expect(
        queryClient.getQueryData(queryKeys.episode(completelyRemovedFromLibrary, 1, 1)),
      ).toBeUndefined();

      const downgraded = queryClient
        .getQueryCache()
        .find({ queryKey: queryKeys.episode(watchedRemovedFromWatchlist, 1, 1) });
      expect(downgraded?.state.data).toEqual(episodeFull);
      expect(downgraded?.gcTime).toBe(TIER_2_GC_TIME);
      expect(downgraded?.meta).toEqual({ persist: true });

      const retainedTier1 = queryClient
        .getQueryCache()
        .find({ queryKey: queryKeys.episode(stillOnWatchlist, 1, 1) });
      expect(retainedTier1?.gcTime).toBe(Infinity);
      expect(retainedTier1?.meta).toEqual({ persist: true, tier: 1 });

      expect(queryClient.getQueryData(queryKeys.episode(browsedShow, 1, 2))).toEqual(episode2Full);
    });

    it('clears all cached episodes in clearCache', () => {
      queryClient.setQueryData(queryKeys.episode(showId, 1, 1), episodeFull);
      queryClient.setQueryData(queryKeys.episode(otherShowId, 1, 2), episode2Full);

      service.clearCache();

      expect(service.getCachedEpisodes()).toEqual({});
    });
  });

  describe('IndexedDB persistence round-trip', () => {
    let dbName: string;

    beforeEach(() => {
      dbName = `${QUERY_CACHE_DB_NAME}-episode-service-${crypto.randomUUID()}`;
    });

    afterEach(async () => {
      await deleteIndexedDb(dbName);
    });

    it('persists visited and Watchlist S1E1 episodes to IndexedDB and restores them on reboot', async () => {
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
      const firstService = TestBed.inject(EpisodeService);
      const firstApi = TestBed.inject(EpisodeApiService);
      const firstHttp = TestBed.inject(HttpTestingController);

      const syncPilot = firstService.syncEpisode(showId, 1, 1, { tier: 1 });
      const fetchVisited = firstClient.query(firstApi.episodeQueryOptions(showId, 1, 2));
      await Promise.resolve();
      firstHttp
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/1?extended=full`)
        .flush(episodeFull);
      firstHttp
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/2?extended=full`)
        .flush(episode2Full);
      await Promise.all([syncPilot, fetchVisited]);
      firstHttp.verify();

      const saved = await firstPersister.restoreClient();
      expect(saved?.clientState.queries).toHaveLength(2);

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
      const secondHttp = TestBed.inject(HttpTestingController);

      expect(secondClient.getQueryData(queryKeys.episode(showId, 1, 1))).toEqual(episodeFull);
      expect(secondClient.getQueryData(queryKeys.episode(showId, 1, 2))).toEqual(episode2Full);
      expect(
        secondClient.getQueryCache().find({ queryKey: queryKeys.episode(showId, 1, 1) })?.gcTime,
      ).toBe(Infinity);
      expect(
        secondClient.getQueryCache().find({ queryKey: queryKeys.episode(showId, 1, 2) })?.gcTime,
      ).toBe(TIER_2_GC_TIME);

      secondHttp.verify();
      httpTesting = secondHttp;
    });

    it('persists Tier 2 -> Tier 1 promotion and Tier 1 -> Tier 2 demotion to IndexedDB without refetching', async () => {
      const bootWithPersistedDb = async (): Promise<{
        client: QueryClient;
        persister: ReturnType<typeof createIndexedDbPersister>;
        episodeService: EpisodeService;
        episodeApi: EpisodeApiService;
        http: HttpTestingController;
      }> => {
        TestBed.resetTestingModule();
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const persister = createIndexedDbPersister({ dbName });
        TestBed.configureTestingModule({
          providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            { provide: QUERY_PERSISTER, useValue: persister },
            provideTanStackQuery(
              () => client,
              withPersistQueryClient(() => inject(QueryPersistenceService).createPersistOptions()),
            ),
          ],
        });
        await TestBed.inject(QueryPersistenceService).whenRestored();
        const http = TestBed.inject(HttpTestingController);
        httpTesting = http;
        return {
          client,
          persister,
          episodeService: TestBed.inject(EpisodeService),
          episodeApi: TestBed.inject(EpisodeApiService),
          http,
        };
      };

      const first = await bootWithPersistedDb();
      const visitedFetch = first.client.query(first.episodeApi.episodeQueryOptions(showId, 1, 1));
      await Promise.resolve();
      first.http
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/1?extended=full`)
        .flush(episodeFull);
      await visitedFetch;

      await first.episodeService.syncEpisode(showId, 1, 1, { tier: 1 });
      first.http.verify();

      const afterPromotion = await first.persister.restoreClient();
      expect(afterPromotion?.clientState.queries[0]?.meta).toEqual({ persist: true, tier: 1 });

      const second = await bootWithPersistedDb();
      const restoredTier1 = second.client
        .getQueryCache()
        .find({ queryKey: queryKeys.episode(showId, 1, 1) });
      expect(restoredTier1?.gcTime).toBe(Infinity);
      expect(restoredTier1?.meta).toEqual({ persist: true, tier: 1 });

      second.episodeService.removeOrphanedEpisodes([showId], []);

      const afterDemotion = await second.persister.restoreClient();
      expect(afterDemotion?.clientState.queries[0]?.meta).toEqual({ persist: true });

      const third = await bootWithPersistedDb();
      const restoredTier2 = third.client
        .getQueryCache()
        .find({ queryKey: queryKeys.episode(showId, 1, 1) });
      expect(restoredTier2?.gcTime).toBe(TIER_2_GC_TIME);
      expect(restoredTier2?.meta).toEqual({ persist: true });
      third.http.verify();
    });
  });

  describe('basic mappers', () => {
    it('returns episode progress by number', () => {
      const seasonProgress: SeasonProgress = {
        aired: 2,
        completed: 1,
        number: 1,
        title: null,
        episodes: [
          { number: 1, completed: true, last_watched_at: null },
          { number: 2, completed: false, last_watched_at: null },
        ],
      };

      expect(service.getEpisodeProgress(seasonProgress, 2)?.number).toBe(2);
      expect(service.getEpisodeProgress(seasonProgress, 9)).toBeUndefined();
    });

    it('converts episode full to basic episode', () => {
      const mapped = service.getEpisodeFromEpisodeFull(episodeFull);

      expect(mapped).toEqual({
        ids: episodeFull.ids,
        number: episodeFull.number,
        season: episodeFull.season,
        title: episodeFull.title,
      });
      expect(service.getEpisodeFromEpisodeFull(null)).toBeNull();
    });

    it('returns next episode from progress and episode map', () => {
      const showProgress = {
        next_episode: {
          ids: { trakt: 102, slug: 's1e2' },
          number: 2,
          season: 1,
          title: 'Episode 2',
        },
      } as never;

      const result = service.toNextEpisode(showProgress, { [episodeId2]: episode2Full }, mockShow);

      expect(result?.title).toBe('Episode 2');
      expect(
        service.toNextEpisode(undefined, { [episodeId2]: episode2Full }, mockShow),
      ).toBeUndefined();
    });

    it('falls back to the compact next episode when its detail is not stored', () => {
      const showProgress = {
        next_episode: {
          ids: { trakt: 102, slug: 's1e2' },
          number: 2,
          season: 1,
          title: 'Episode 2',
        },
      } as never;

      const result = service.toNextEpisode(showProgress, undefined, mockShow);

      expect(result).toBeDefined();
      expect(result?.season).toBe(1);
      expect(result?.number).toBe(2);
      expect(result?.title).toBe('Episode 2');
    });

    it('keeps the air date from the overview next episode in the fallback', () => {
      const showProgress = {
        next_episode: {
          ids: { trakt: 102, slug: 's1e2' },
          number: 2,
          season: 1,
          title: 'Episode 2',
          first_aired: '2026-06-26T20:00:00.000Z',
        },
      } as never;

      const result = service.toNextEpisode(showProgress, undefined, mockShow);

      expect(result).toBeDefined();
      expect(result?.first_aired).toBe('2026-06-26T20:00:00.000Z');
      expect(result?.title).toBe('Episode 2');
    });

    it('blends the stored translation into the compact next episode fallback', () => {
      configService.setLanguage(LanguageShort.DE_DE);
      const showProgress = {
        next_episode: {
          ids: { trakt: 102, slug: 's1e2' },
          number: 2,
          season: 1,
          title: 'Episode 2',
          first_aired: '2026-06-26T20:00:00.000Z',
        },
      } as never;
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 2, 'de-DE'), {
        title: 'Folge 2',
      });
      const translationSpy = vi.spyOn(translationService, 'getEpisodeTranslation');

      const result = service.toNextEpisode(showProgress, undefined, mockShow);

      expect(translationSpy).toHaveBeenCalledWith(mockShow, 1, 2);
      expect(result?.title).toBe('Folge 2');
      expect(result?.first_aired).toBe('2026-06-26T20:00:00.000Z');
    });
  });

  describe('fetchEpisodesFromShow', () => {
    it('returns empty object when tmdb show is missing', async () => {
      const episodes = await api.fetchEpisodesFromShow(null, mockShow);
      expect(episodes).toEqual({});
    });

    it('returns episodes grouped by season number', async () => {
      const tmdbShow = {
        seasons: [{ season_number: 1 }, { season_number: 2 }],
      } as never;
      vi.spyOn(seasonApi, 'getSeasonEpisodes').mockResolvedValue([episodeFull]);

      const grouped = await api.fetchEpisodesFromShow(tmdbShow, mockShow);

      expect(grouped['1']?.length).toBe(1);
      expect(grouped['2']?.length).toBe(1);
    });

    it('handles season fetch errors by returning empty season list', async () => {
      const tmdbShow = {
        seasons: [{ season_number: 1 }],
      } as never;
      vi.spyOn(seasonApi, 'getSeasonEpisodes').mockRejectedValue(new Error('404'));

      const grouped = await api.fetchEpisodesFromShow(tmdbShow, mockShow);

      expect(grouped['1']).toEqual([]);
    });
  });

  describe('fetchCalendar', () => {
    it('calls calendar endpoint with date and days', async () => {
      const promise = api.fetchCalendar(14, '2025-01-01');
      httpTesting.expectOne('https://api.trakt.tv/calendars/my/shows/2025-01-01/14').flush([]);

      await expect(promise).resolves.toEqual([]);
    });
  });

  describe('addMissingShowProgress', () => {
    it('delegates aired-entry reconciliation to ShowService using cached episodes', () => {
      const reconcileSpy = vi.spyOn(
        TestBed.inject(ShowProgressCacheService),
        'reconcileAiredEntries',
      );
      queryClient.setQueryData(queryKeys.episode(showId, 1, 2), episode2Full);
      queryClient.setQueryData(queryKeys.showsProgressOverview(), {
        [String(showId)]: {
          aired: 1,
          completed: 0,
          next_episode: null,
          last_episode: null,
          last_watched_at: null,
          reset_at: null,
        } as ShowProgress,
      });

      service.addMissingShowProgress();

      expect(reconcileSpy).toHaveBeenCalledWith({ [episodeId2]: episode2Full });
    });
  });

  describe('addEpisode and removeEpisode', () => {
    it('posts an add episode request immediately by default', async () => {
      const episode = {
        ids: episodeFull.ids,
        season: 1,
        number: 1,
        title: 'Episode 1',
      } as Episode;

      const resultPromise = firstValueFrom(service.addEpisode(episode));
      const request = httpTesting.expectOne('https://api.trakt.tv/sync/history');
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({
        episodes: [{ ids: episodeFull.ids }],
        watched_at: expect.any(String),
      });
      request.flush({ not_found: { episodes: [] } });

      expect(await resultPromise).toEqual({ not_found: { episodes: [] } });
    });

    it('buffers add episodes when batching is requested', async () => {
      vi.useFakeTimers();

      const resultPromise = firstValueFrom(
        service.addEpisode(
          {
            ids: episodeFull.ids,
            season: 1,
            number: 1,
            title: 'Episode 1',
          } as Episode,
          new Date(),
          { batch: true },
        ),
      );

      vi.advanceTimersByTime(1200);
      const request = httpTesting.expectOne('https://api.trakt.tv/sync/history');
      expect(request.request.body).toEqual({
        episodes: [{ ids: episodeFull.ids }],
        watched_at: expect.any(String),
      });
      request.flush({ not_found: { episodes: [] } });

      expect(await resultPromise).toEqual({ not_found: { episodes: [] } });
      vi.useRealTimers();
    });

    it('batches multiple add episodes into one history request', async () => {
      vi.useFakeTimers();
      const firstEpisode = { ...episodeFull, ids: { ...episodeFull.ids, trakt: 201 } } as Episode;
      const secondEpisode = {
        ...episode2Full,
        ids: { ...episode2Full.ids, trakt: 202 },
      } as Episode;

      const firstRequest = firstValueFrom(
        service.addEpisode(firstEpisode, new Date(), { batch: true }),
      );
      const secondRequest = firstValueFrom(
        service.addEpisode(secondEpisode, new Date(), { batch: true }),
      );
      vi.advanceTimersByTime(1200);

      const request = httpTesting.expectOne('https://api.trakt.tv/sync/history');
      expect(request.request.body).toEqual({
        episodes: [{ ids: firstEpisode.ids }, { ids: secondEpisode.ids }],
        watched_at: expect.any(String),
      });
      request.flush({ not_found: { episodes: [] } });
      await Promise.all([firstRequest, secondRequest]);
      vi.useRealTimers();
    });

    it('flushes a batched add when the caller subscribes after the batch window', async () => {
      vi.useFakeTimers();

      const response$ = service.addEpisode(
        {
          ids: episodeFull.ids,
          season: 1,
          number: 1,
          title: 'Episode 1',
        } as Episode,
        new Date(),
        { batch: true },
      );

      vi.advanceTimersByTime(1200);
      vi.useRealTimers();

      const request = httpTesting.expectOne('https://api.trakt.tv/sync/history');
      request.flush({ not_found: { episodes: [] } });

      await expect(firstValueFrom(response$)).resolves.toEqual({ not_found: { episodes: [] } });
    });

    it('flushes a batched remove when the caller subscribes after the batch window', async () => {
      vi.useFakeTimers();

      const response$ = service.removeEpisode(
        {
          ids: episodeFull.ids,
          season: 1,
          number: 1,
          title: 'Episode 1',
        } as Episode,
        { batch: true },
      );

      vi.advanceTimersByTime(1200);
      vi.useRealTimers();

      const request = httpTesting.expectOne('https://api.trakt.tv/sync/history/remove');
      request.flush({ not_found: { episodes: [] } });

      await expect(firstValueFrom(response$)).resolves.toEqual({ not_found: { episodes: [] } });
    });

    it('posts a remove episode request immediately by default', async () => {
      const episode = {
        ids: episodeFull.ids,
        season: 1,
        number: 1,
        title: 'Episode 1',
      } as Episode;

      const resultPromise = firstValueFrom(service.removeEpisode(episode));
      const request = httpTesting.expectOne('https://api.trakt.tv/sync/history/remove');
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({
        episodes: [{ ids: episodeFull.ids }],
      });
      request.flush({ not_found: { episodes: [] } });

      expect(await resultPromise).toEqual({ not_found: { episodes: [] } });
    });

    it('buffers remove episodes when batching is requested', async () => {
      vi.useFakeTimers();

      const resultPromise = firstValueFrom(
        service.removeEpisode(
          {
            ids: episodeFull.ids,
            season: 1,
            number: 1,
            title: 'Episode 1',
          } as Episode,
          { batch: true },
        ),
      );

      vi.advanceTimersByTime(1200);
      const request = httpTesting.expectOne('https://api.trakt.tv/sync/history/remove');
      expect(request.request.body).toEqual({
        episodes: [{ ids: episodeFull.ids }],
      });
      request.flush({ not_found: { episodes: [] } });

      expect(await resultPromise).toEqual({ not_found: { episodes: [] } });
      vi.useRealTimers();
    });
  });
});
