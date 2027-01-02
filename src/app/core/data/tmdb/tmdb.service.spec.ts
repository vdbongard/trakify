import { computed, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { withPersistQueryClient } from '@tanstack/angular-query-persist-client';
import { buildTmdbShowStateMap } from './tmdb-show-queries.helpers';
import { TmdbService } from './tmdb.service';
import { TmdbApiService } from './tmdb.api.service';
import { TranslationService } from '@core/data/translations/translation.service';
import { ConfigService } from '@core/config/config.service';
import { QueryPersistenceService } from '@core/query/query-persistence.service';
import { Subject } from 'rxjs';
import {
  DEFAULT_RATE_LIMIT_CONFIG,
  DISCOVERY_GC_TIME,
  QUERY_CACHE_DB_NAME,
  TIER_2_GC_TIME,
  TMDB_SHOW_EXTENDED_STRING,
} from '@constants';
import {
  createIndexedDbPersister,
  QUERY_PERSISTER,
  shouldDehydrateQuery,
} from '@core/query/query-persistence';
import { queryKeys } from '@core/query/query-keys';
import { deleteIndexedDb } from '@shared/mocks/indexed-db';
import { mockShow } from '@shared/mocks/mockShow';
import { rateLimit, resetRateLimit } from '@core/http/rate-limit';
import type { TmdbEpisode, TmdbSeason } from '@type/tmdb/episode';
import type { TmdbShow } from '@type/tmdb/show';
import type { ShowProgress } from '@type/trakt/progress';
import type { Show } from '@type/trakt/show';

describe('TmdbService', () => {
  let service: TmdbService;
  let api: TmdbApiService;
  let queryClient: QueryClient;
  let httpMock: HttpTestingController;
  let languageSignal: ReturnType<typeof signal<string>>;
  let translationServiceMock: {
    getShowTranslation: ReturnType<typeof vi.fn>;
    translateShow: ReturnType<typeof vi.fn>;
    ensureShowTranslation: ReturnType<typeof vi.fn>;
    getEpisodeTranslation: ReturnType<typeof vi.fn>;
  };

  const showId = mockShow.ids.tmdb!;
  const extendedSuffix = TMDB_SHOW_EXTENDED_STRING;

  const tmdbShow: TmdbShow = {
    id: showId,
    name: 'TMDB Show',
    overview: 'Overview',
    created_by: [],
    episode_run_time: [45],
    first_air_date: '2020-01-01',
    genres: [],
    homepage: 'https://example.com',
    networks: [],
    number_of_episodes: 10,
    poster_path: '/poster.jpg',
    seasons: [
      {
        air_date: '2020-01-01',
        episode_count: 10,
        id: 1,
        name: 'Season 1',
        overview: 'Season overview',
        poster_path: '/season.jpg',
        season_number: 1,
      },
    ],
    status: 'Ended',
    type: 'Scripted',
    vote_average: 7,
    vote_count: 100,
  };

  const tmdbSeason: TmdbSeason = {
    id: 10,
    name: 'Season 1',
    poster_path: '/season.jpg',
    episodes: [
      {
        id: 200,
        name: 'Episode 1',
        episode_number: 1,
        season_number: 1,
        air_date: '2020-01-01',
      },
    ],
  };

  const tmdbEpisode: TmdbEpisode = {
    id: 200,
    name: 'Episode 1',
    episode_number: 1,
    season_number: 1,
    air_date: '2020-01-01',
    still_path: '/still.jpg',
  };

  beforeEach(() => {
    resetRateLimit();
    localStorage.clear();
    languageSignal = signal('en-US');
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    translationServiceMock = {
      getShowTranslation: vi.fn(() => undefined),
      translateShow: vi.fn((show: Show) => show),
      ensureShowTranslation: vi.fn(() => Promise.resolve(undefined)),
      getEpisodeTranslation: vi.fn(() => undefined),
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
        { provide: TranslationService, useValue: translationServiceMock },
        {
          provide: ConfigService,
          useValue: {
            config: {
              signal: (): { language: string } => ({ language: languageSignal() }),
            },
          },
        },
      ],
    });

    service = TestBed.inject(TmdbService);
    api = TestBed.inject(TmdbApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe('unified query options', () => {
    it('configures Tier 2 persistence options for TMDB Show summary, detail, Season, and Episode queries', () => {
      const showOptions = api.tmdbShowQueryOptions(mockShow, 'en-US');
      const showDetailOptions = api.tmdbShowDetailQueryOptions(mockShow, 'en-US');
      const seasonOptions = api.tmdbSeasonQueryOptions(showId, 1);
      const episodeOptions = api.tmdbEpisodeQueryOptions(showId, 1, 2);

      expect(showOptions.queryKey).toEqual(queryKeys.tmdbShow(showId, 'en-US'));
      expect(showOptions.meta).toEqual({ persist: true });
      expect(showOptions.gcTime).toBe(TIER_2_GC_TIME);
      expect(showOptions.staleTime).toBe(Infinity);
      expect(showOptions.refetchOnWindowFocus).toBe(false);
      expect(showOptions.enabled).toBe(true);

      expect(showDetailOptions.queryKey).toEqual(queryKeys.tmdbShowDetail(showId, 'en-US'));
      expect(showDetailOptions.meta).toEqual({ persist: true });
      expect(showDetailOptions.gcTime).toBe(TIER_2_GC_TIME);
      expect(showDetailOptions.staleTime).toBe(Infinity);
      expect(showDetailOptions.refetchOnWindowFocus).toBe(false);
      expect(showDetailOptions.enabled).toBe(true);

      expect(seasonOptions.queryKey).toEqual(queryKeys.tmdbSeason(showId, 1));
      expect(seasonOptions.meta).toEqual({ persist: true });
      expect(seasonOptions.gcTime).toBe(TIER_2_GC_TIME);
      expect(seasonOptions.staleTime).toBe(Infinity);
      expect(seasonOptions.refetchOnWindowFocus).toBe(false);
      expect(seasonOptions.enabled).toBe(true);

      expect(episodeOptions.queryKey).toEqual(queryKeys.tmdbEpisode(showId, 1, 2));
      expect(episodeOptions.meta).toEqual({ persist: true });
      expect(episodeOptions.gcTime).toBe(TIER_2_GC_TIME);
      expect(episodeOptions.staleTime).toBe(Infinity);
      expect(episodeOptions.refetchOnWindowFocus).toBe(false);
      expect(episodeOptions.enabled).toBe(true);
    });

    it('disables queries when TMDB id or season/episode numbers are missing', () => {
      const showWithoutTmdb: Show = { ...mockShow, ids: { ...mockShow.ids, tmdb: null } };

      expect(api.tmdbShowQueryOptions(showWithoutTmdb).enabled).toBe(false);
      expect(api.tmdbShowDetailQueryOptions(showWithoutTmdb).enabled).toBe(false);
      expect(api.tmdbSeasonQueryOptions(null, 1).enabled).toBe(false);
      expect(api.tmdbSeasonQueryOptions(showId, undefined).enabled).toBe(false);
      expect(api.tmdbEpisodeQueryOptions(null, 1, 1).enabled).toBe(false);
      expect(api.tmdbEpisodeQueryOptions(showId, 1, undefined).enabled).toBe(false);
    });
  });

  describe('fetching, parsing, and caching via QueryClient without localStorage writes', () => {
    it('fetches lightweight TMDB Show summary without append_to_response and omits extended detail keys', async () => {
      const resultPromise = service.ensureTmdbShow(mockShow);
      await Promise.resolve();

      const request = httpMock.expectOne(`https://api.themoviedb.org/3/tv/${showId}`);
      request.flush({
        ...tmdbShow,
        backdrop_path: '/ignored-backdrop.jpg',
        next_episode_to_air: {
          id: 6382650,
          name: 'Episode 1',
          overview: 'Pilot overview',
          season_number: 1,
          episode_number: 1,
          air_date: '2026-12-25',
          still_path: null,
          runtime: 60,
          vote_average: 0,
          vote_count: 0,
        },
      });

      const result = await resultPromise;

      expect(result.next_episode_to_air).toEqual({
        id: 6382650,
        name: 'Episode 1',
        season_number: 1,
        episode_number: 1,
        air_date: '2026-12-25',
        still_path: null,
      });
      expect(result.aggregate_credits).toBeUndefined();
      expect(result.videos).toBeUndefined();
      expect(result.external_ids).toBeUndefined();
      expect(result.backdrop_path).toBeUndefined();

      expect(localStorage.getItem('tmdbShows')).toBeNull();
      expect(queryClient.getQueryData(queryKeys.tmdbShow(showId, 'en-US'))).toEqual(result);

      const cached = await service.ensureTmdbShow(mockShow);
      expect(cached).toEqual(result);
    });

    it('fetches and parses extended TMDB Show detail keeping all cast, filtering trailers, and seeding summary cache', async () => {
      const resultPromise = queryClient.query({
        ...api.tmdbShowDetailQueryOptions(mockShow, 'en-US'),
        staleTime: 'static',
      });
      await Promise.resolve();

      const request = httpMock.expectOne(
        `https://api.themoviedb.org/3/tv/${showId}${extendedSuffix}`,
      );
      request.flush({
        ...tmdbShow,
        backdrop_path: '/ignored-backdrop.jpg',
        next_episode_to_air: {
          id: 6382650,
          name: 'Episode 1',
          overview: 'Pilot overview',
          season_number: 1,
          episode_number: 1,
          air_date: '2026-12-25',
          still_path: null,
          runtime: 60,
          vote_average: 0,
          vote_count: 0,
        },
        external_ids: {
          facebook_id: 'fb-show',
          freebase_id: null,
          freebase_mid: null,
          imdb_id: 'tt1234567',
          instagram_id: 'ig-show',
          tvdb_id: 123,
          tvrage_id: null,
          twitter_id: 'tw-show',
        },
        aggregate_credits: {
          cast: Array.from({ length: 25 }, (_, i) => ({
            adult: false,
            gender: 1,
            id: i + 1,
            known_for_department: 'Acting',
            name: `Actor ${i + 1}`,
            original_name: `Actor ${i + 1}`,
            popularity: 10,
            profile_path: null,
            roles: [],
            total_episode_count: 5,
            order: i,
          })),
          crew: [
            {
              adult: false,
              gender: 1,
              id: 99,
              known_for_department: 'Directing',
              name: 'Director',
              original_name: 'Director',
              popularity: 1,
              profile_path: null,
              jobs: [],
              department: 'Directing',
              total_episode_count: 1,
            },
          ],
        },
        videos: {
          results: [
            {
              id: '1',
              iso_639_1: 'en',
              iso_3166_1: 'US',
              key: 'abc',
              name: 'Official Trailer',
              official: true,
              published_at: '2020-01-01T00:00:00Z',
              site: 'YouTube',
              size: 1080,
              type: 'Trailer',
            },
            {
              id: '2',
              iso_639_1: 'en',
              iso_3166_1: 'US',
              key: 'def',
              name: 'Clip',
              official: true,
              published_at: '2020-01-01T00:00:00Z',
              site: 'YouTube',
              size: 1080,
              type: 'Clip',
            },
          ],
        },
      });

      const result = await resultPromise;

      expect(result.aggregate_credits?.cast).toHaveLength(25);
      expect(result.aggregate_credits?.crew).toBeUndefined();
      expect(result.videos?.results.map((v) => v.type)).toEqual(['Trailer']);
      expect(result.external_ids?.instagram_id).toBe('ig-show');
      expect(Object.keys(result).sort()).toEqual(['aggregate_credits', 'external_ids', 'videos']);
      expect(queryClient.getQueryData(queryKeys.tmdbShowDetail(showId, 'en-US'))).toEqual(result);

      const seededSummary = service.getCachedTmdbShow(showId, 'en-US');
      expect(seededSummary?.poster_path).toBe('/poster.jpg');
      expect(seededSummary?.backdrop_path).toBeUndefined();
      expect(seededSummary?.aggregate_credits).toBeUndefined();
      expect(seededSummary?.videos).toBeUndefined();
      expect(seededSummary?.external_ids).toBeUndefined();

      const seededSummaryQuery = queryClient
        .getQueryCache()
        .find({ queryKey: queryKeys.tmdbShow(showId, 'en-US'), exact: true });
      expect(seededSummaryQuery?.meta).toEqual({ persist: true });
      expect(seededSummaryQuery?.gcTime).toBe(TIER_2_GC_TIME);
    });

    it('applies show translation when language is not en-US', async () => {
      languageSignal.set('de-DE');
      translationServiceMock.ensureShowTranslation.mockResolvedValue({
        title: 'Lokalisierter Titel',
        overview: 'Deutsche Beschreibung',
      });

      const resultPromise = service.ensureTmdbShow(mockShow);
      await Promise.resolve();

      const request = httpMock.expectOne(`https://api.themoviedb.org/3/tv/${showId}`);
      request.flush(tmdbShow);

      const result = await resultPromise;

      expect(result.name).toBe('Lokalisierter Titel');
      expect(result.overview).toBe('Deutsche Beschreibung');
      expect(translationServiceMock.ensureShowTranslation).toHaveBeenCalledWith(mockShow, {
        language: 'de-DE',
      });
    });

    it('fetches, parses, and caches TMDB Season in QueryClient without localStorage writes', async () => {
      const resultPromise = service.ensureTmdbSeason(showId, 1);
      await Promise.resolve();

      const request = httpMock.expectOne(`https://api.themoviedb.org/3/tv/${showId}/season/1`);
      request.flush({
        ...tmdbSeason,
        overview: 'Dropped season overview',
        episodes: [
          {
            ...tmdbSeason.episodes[0],
            overview: 'Dropped episode overview',
            still_path: '/dropped-still.jpg',
          },
        ],
      });

      const result = await resultPromise;

      expect(result).toEqual(tmdbSeason);
      expect(localStorage.getItem('tmdbSeasons')).toBeNull();
      expect(service.getCachedTmdbSeason(showId, 1)).toEqual(tmdbSeason);
      expect(service.getTmdbEpisode(mockShow, 1, 1)?.id).toBe(200);
      expect(service.getTmdbEpisode(mockShow, 1, 99)).toBeUndefined();

      const cached = await service.ensureTmdbSeason(showId, 1);
      expect(cached).toEqual(tmdbSeason);
    });

    it('fetches, parses, and caches TMDB Episode in QueryClient without localStorage writes', async () => {
      const resultPromise = queryClient.query({
        ...api.tmdbEpisodeQueryOptions(showId, 1, 1),
        staleTime: 'static',
      });
      await Promise.resolve();

      const request = httpMock.expectOne(
        `https://api.themoviedb.org/3/tv/${showId}/season/1/episode/1`,
      );
      request.flush({
        ...tmdbEpisode,
        overview: 'Dropped episode overview',
        runtime: 50,
      });

      const result = await resultPromise;

      expect(result).toEqual(tmdbEpisode);
      expect(localStorage.getItem('tmdbEpisodes')).toBeNull();
      expect(queryClient.getQueryData(queryKeys.tmdbEpisode(showId, 1, 1))).toEqual(tmdbEpisode);
    });

    it('translates TMDB Episode using TranslationService', () => {
      translationServiceMock.getEpisodeTranslation.mockReturnValue({ title: 'Pilotfolge' });

      const result = service.translateTmdbEpisode(mockShow, 1, 1, tmdbEpisode);

      expect(result?.name).toBe('Pilotfolge');
      expect(translationServiceMock.getEpisodeTranslation).toHaveBeenCalledWith(mockShow, 1, 1);
    });

    it('tolerates 404 in syncTmdbEpisode while propagating non-404 errors', async () => {
      const notFoundPromise = service.syncTmdbEpisode(showId, 1, 1);
      await Promise.resolve();
      httpMock
        .expectOne(`https://api.themoviedb.org/3/tv/${showId}/season/1/episode/1`)
        .flush({}, { status: 404, statusText: 'Not Found' });
      await expect(notFoundPromise).resolves.toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.tmdbEpisode(showId, 1, 1))).toBeUndefined();

      const serverErrorPromise = service.syncTmdbEpisode(showId, 1, 2);
      await Promise.resolve();
      httpMock
        .expectOne(`https://api.themoviedb.org/3/tv/${showId}/season/1/episode/2`)
        .flush({}, { status: 500, statusText: 'Server Error' });
      await expect(serverErrorPromise).rejects.toThrow();
    });

    it('forces a fresh fetch and translation refresh across summary and detail caches on refreshTmdbShow', async () => {
      languageSignal.set('de-DE');
      queryClient.setQueryData(queryKeys.tmdbShow(showId, 'de-DE'), tmdbShow);
      queryClient.setQueryData(queryKeys.tmdbShowDetail(showId, 'de-DE'), {
        aggregate_credits: { cast: [] },
        videos: { results: [] },
      });
      translationServiceMock.ensureShowTranslation.mockResolvedValue({
        title: 'Aktualisierter Titel',
      });

      const refreshPromise = service.refreshTmdbShow(mockShow);
      await Promise.resolve();
      const request = httpMock.expectOne(
        `https://api.themoviedb.org/3/tv/${showId}${extendedSuffix}`,
      );
      request.flush({
        ...tmdbShow,
        poster_path: '/refreshed-poster.jpg',
        external_ids: {
          facebook_id: null,
          freebase_id: null,
          freebase_mid: null,
          imdb_id: 'tt9999999',
          instagram_id: 'refreshed-ig',
          tvdb_id: null,
          tvrage_id: null,
          twitter_id: null,
        },
        videos: { results: [] },
      });

      const refreshed = await refreshPromise;
      expect(refreshed.poster_path).toBe('/refreshed-poster.jpg');
      expect(refreshed.name).toBe('Aktualisierter Titel');
      expect(refreshed.external_ids?.instagram_id).toBe('refreshed-ig');
      expect(service.getCachedTmdbShow(showId, 'de-DE')?.poster_path).toBe('/refreshed-poster.jpg');
      expect(queryClient.getQueryData(queryKeys.tmdbShowDetail(showId, 'de-DE'))).toEqual({
        external_ids: {
          facebook_id: null,
          freebase_id: null,
          freebase_mid: null,
          imdb_id: 'tt9999999',
          instagram_id: 'refreshed-ig',
          tvdb_id: null,
          tvrage_id: null,
          twitter_id: null,
        },
        videos: { results: [] },
      });
      expect(translationServiceMock.ensureShowTranslation).toHaveBeenCalledWith(mockShow, {
        language: 'de-DE',
        force: true,
      });
    });
  });

  describe('cache helpers and eviction', () => {
    it('removes cached TMDB Show summary and detail across languages on removeShow', () => {
      queryClient.setQueryData(queryKeys.tmdbShow(showId, 'en-US'), tmdbShow);
      queryClient.setQueryData(queryKeys.tmdbShow(showId, 'de-DE'), tmdbShow);
      queryClient.setQueryData(queryKeys.tmdbShowDetail(showId, 'en-US'), tmdbShow);
      queryClient.setQueryData(queryKeys.tmdbShowDetail(showId, 'de-DE'), tmdbShow);

      service.removeShow(showId);

      expect(service.getCachedTmdbShow(showId, 'en-US')).toBeUndefined();
      expect(service.getCachedTmdbShow(showId, 'de-DE')).toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.tmdbShowDetail(showId, 'en-US'))).toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.tmdbShowDetail(showId, 'de-DE'))).toBeUndefined();
    });

    it('clears all TMDB queries on clearCache without affecting unrelated queries', () => {
      queryClient.setQueryData(queryKeys.tmdbShow(showId, 'en-US'), tmdbShow);
      queryClient.setQueryData(queryKeys.tmdbShowDetail(showId, 'en-US'), tmdbShow);
      queryClient.setQueryData(queryKeys.tmdbSeason(showId, 1), tmdbSeason);
      queryClient.setQueryData(queryKeys.tmdbEpisode(showId, 1, 1), tmdbEpisode);
      queryClient.setQueryData(['unrelated'], 'keep');

      service.clearCache();

      expect(queryClient.getQueryData(queryKeys.tmdbShow(showId, 'en-US'))).toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.tmdbShowDetail(showId, 'en-US'))).toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.tmdbSeason(showId, 1))).toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.tmdbEpisode(showId, 1, 1))).toBeUndefined();
      expect(queryClient.getQueryData(['unrelated'])).toBe('keep');
    });

    it('resolves toTmdbSeason from cached TMDB Season', () => {
      expect(service.toTmdbSeason(mockShow, undefined)).toBeUndefined();

      queryClient.setQueryData(queryKeys.tmdbSeason(showId, 1), tmdbSeason);
      const showProgress = {
        next_episode: {
          ids: { trakt: 1, slug: 'ep' },
          number: 1,
          season: 1,
          title: 'Next',
        },
      } as unknown as ShowProgress;

      expect(service.toTmdbSeason(mockShow, showProgress)?.id).toBe(tmdbSeason.id);
    });

    it('isolates cached TMDB show and season reactivity by TMDB id', () => {
      const otherShowId = showId + 1;
      let reads = 0;
      const tracked = TestBed.runInInjectionContext(() => {
        const current = computed(() => {
          reads++;
          return service.getCachedTmdbShow(showId, 'en-US')?.poster_path;
        });
        return current;
      });

      expect(tracked()).toBeUndefined();
      expect(reads).toBe(1);

      queryClient.setQueryData(queryKeys.tmdbShow(otherShowId, 'en-US'), {
        ...tmdbShow,
        id: otherShowId,
      });
      expect(tracked()).toBeUndefined();
      expect(reads).toBe(1);

      queryClient.setQueryData(queryKeys.tmdbSeason(showId, 1), tmdbSeason);
      expect(tracked()).toBeUndefined();
      expect(reads).toBe(1);

      queryClient.setQueryData(queryKeys.tmdbShow(showId, 'en-US'), tmdbShow);
      expect(tracked()).toBe('/poster.jpg');
      expect(reads).toBe(2);
    });
  });

  describe('query helpers', () => {
    it('builds empty query list for undefined shows and skips shows without TMDB id', () => {
      const showWithoutTmdb: Show = { ...mockShow, ids: { ...mockShow.ids, tmdb: null } };
      const emptyQueries = TestBed.runInInjectionContext(() =>
        service.getTmdbShowQueries(signal(undefined)),
      );
      const filteredQueries = TestBed.runInInjectionContext(() =>
        service.getTmdbShowQueries(signal([showWithoutTmdb])),
      );

      expect(emptyQueries()).toEqual([]);
      expect(filteredQueries()).toEqual([]);
    });

    it('deduplicates shows with the same TMDB id and joins show infos with translated show titles', () => {
      queryClient.setQueryData(queryKeys.tmdbShow(showId, 'en-US'), tmdbShow);
      translationServiceMock.translateShow.mockReturnValue({
        ...mockShow,
        title: 'Lokalisierter Titel',
      });

      const queries = TestBed.runInInjectionContext(() =>
        service.getTmdbShowQueries(signal([mockShow, mockShow])),
      );
      expect(queries()).toHaveLength(1);

      const merged = service.getShowsInfosWithTmdb(queries, signal([{ show: mockShow }]));
      expect(merged()[0].tmdbShow?.id).toBe(tmdbShow.id);
      expect(merged()[0].show.title).toBe('Lokalisierter Titel');
    });
  });

  describe('IndexedDB persistence round-trip', () => {
    let dbName: string;

    beforeEach(() => {
      dbName = `${QUERY_CACHE_DB_NAME}-tmdb-test-${crypto.randomUUID()}`;
    });

    afterEach(async () => {
      await deleteIndexedDb(dbName);
    });

    it('persists TMDB Show, Season, and Episode in IndexedDB and restores them across sessions', async () => {
      TestBed.resetTestingModule();

      const firstPersister = createIndexedDbPersister({ dbName });
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: QUERY_PERSISTER, useValue: firstPersister },
          provideTanStackQuery(
            () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
            withPersistQueryClient(() => inject(QueryPersistenceService).createPersistOptions()),
          ),
          { provide: TranslationService, useValue: translationServiceMock },
        ],
      });

      const firstPersistence = TestBed.inject(QueryPersistenceService);
      await firstPersistence.whenRestored();

      const firstTmdb = TestBed.inject(TmdbService);
      const firstTmdbApi = TestBed.inject(TmdbApiService);
      const firstClient = TestBed.inject(QueryClient);
      const firstHttp = TestBed.inject(HttpTestingController);

      const showDetailPromise = firstClient.query({
        ...firstTmdbApi.tmdbShowDetailQueryOptions(mockShow, 'en-US'),
        staleTime: 'static',
      });
      const seasonPromise = firstTmdb.ensureTmdbSeason(showId, 1);
      const episodePromise = firstClient.query({
        ...firstTmdbApi.tmdbEpisodeQueryOptions(showId, 1, 1),
        staleTime: 'static',
      });
      await Promise.resolve();

      firstHttp.expectOne(`https://api.themoviedb.org/3/tv/${showId}${extendedSuffix}`).flush({
        ...tmdbShow,
        videos: { results: [] },
      });
      firstHttp.expectOne(`https://api.themoviedb.org/3/tv/${showId}/season/1`).flush(tmdbSeason);
      firstHttp
        .expectOne(`https://api.themoviedb.org/3/tv/${showId}/season/1/episode/1`)
        .flush(tmdbEpisode);

      await Promise.all([showDetailPromise, seasonPromise, episodePromise]);
      firstHttp.verify();

      const persisted = await firstPersister.restoreClient();
      expect(persisted?.clientState.queries).toHaveLength(4);

      TestBed.resetTestingModule();

      const secondPersister = createIndexedDbPersister({ dbName });
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: QUERY_PERSISTER, useValue: secondPersister },
          provideTanStackQuery(
            () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
            withPersistQueryClient(() => inject(QueryPersistenceService).createPersistOptions()),
          ),
          { provide: TranslationService, useValue: translationServiceMock },
        ],
      });

      const secondPersistence = TestBed.inject(QueryPersistenceService);
      await secondPersistence.whenRestored();

      const secondTmdb = TestBed.inject(TmdbService);
      const secondClient = TestBed.inject(QueryClient);
      httpMock = TestBed.inject(HttpTestingController);

      expect(secondTmdb.getCachedTmdbShow(showId, 'en-US')?.poster_path).toBe('/poster.jpg');
      expect(secondClient.getQueryData(queryKeys.tmdbShowDetail(showId, 'en-US'))).toEqual({
        videos: { results: [] },
      });
      expect(secondTmdb.getCachedTmdbSeason(showId, 1)).toEqual(tmdbSeason);
      expect(secondClient.getQueryData(queryKeys.tmdbEpisode(showId, 1, 1))).toEqual(tmdbEpisode);
    });
  });

  it('starts TMDB requests without queuing behind saturated Trakt rate-limit slots', async () => {
    const traktSlots = Array.from(
      { length: DEFAULT_RATE_LIMIT_CONFIG.concurrency },
      () => new Subject<void>(),
    );
    const subscriptions = traktSlots.map((slot) => slot.pipe(rateLimit()).subscribe());

    try {
      await Promise.resolve();
      const tmdbPromise = service.ensureTmdbShow(mockShow, 'en-US');
      await Promise.resolve();
      await Promise.resolve();

      httpMock.expectOne(`https://api.themoviedb.org/3/tv/${showId}`).flush(tmdbShow);
      expect(await tmdbPromise).toEqual(tmdbShow);
    } finally {
      for (const subscription of subscriptions) {
        subscription.unsubscribe();
      }
    }
  });

  describe('buildTmdbShowStateMap', () => {
    it('maps loaded shows (including redirected TMDB ids) to data, errored queries to null, and pending queries to absent', () => {
      const shows: Show[] = [
        { title: 'Loaded', year: 2024, ids: { trakt: 1, slug: 'loaded', tmdb: 101 } },
        { title: 'Redirected', year: 2024, ids: { trakt: 2, slug: 'redirected', tmdb: 202 } },
        { title: 'Errored', year: 2024, ids: { trakt: 3, slug: 'errored', tmdb: 103 } },
        { title: 'Pending', year: 2024, ids: { trakt: 4, slug: 'pending', tmdb: 104 } },
      ];
      const loadedShow = { ...tmdbShow, id: 101, name: 'Loaded' };
      const redirectedShow = { ...tmdbShow, id: 999, name: 'Redirected' };

      const map = buildTmdbShowStateMap(shows, [
        { data: (): TmdbShow => loadedShow, isError: (): boolean => false },
        { data: (): TmdbShow => redirectedShow, isError: (): boolean => false },
        { data: (): undefined => undefined, isError: (): boolean => true },
        { data: (): undefined => undefined, isError: (): boolean => false },
      ]);

      expect(map.get(101)).toBe(loadedShow);
      expect(map.get(202)).toBe(redirectedShow);
      expect(map.get(999)).toBe(redirectedShow);
      expect(map.get(103)).toBeNull();
      expect(map.has(104)).toBe(false);
    });
  });

  describe('selective persistence for getTmdbShowQueries', () => {
    it('persists only shows matched by shouldPersist, never downgrades persisted entries, and upgrades on normal access', async () => {
      const libraryShow: Show = {
        ...mockShow,
        title: 'Library Show',
        ids: { trakt: 11, slug: 'library-show', tmdb: 501 },
      };
      const surfedShow: Show = {
        ...mockShow,
        title: 'Surfed Show',
        ids: { trakt: 12, slug: 'surfed-show', tmdb: 502 },
      };
      const alreadyPersistedShow: Show = {
        ...mockShow,
        title: 'Already Visited Show',
        ids: { trakt: 13, slug: 'already-visited-show', tmdb: 503 },
      };

      const persistedPromise = service.ensureTmdbShow(alreadyPersistedShow, 'en-US');
      await Promise.resolve();
      httpMock
        .expectOne('https://api.themoviedb.org/3/tv/503')
        .flush({ ...tmdbShow, id: 503, name: 'Already Visited Show' });
      await persistedPromise;

      const showsSignal = signal<Show[]>([libraryShow, surfedShow, alreadyPersistedShow]);
      const queries = TestBed.runInInjectionContext(() =>
        service.getTmdbShowQueries(showsSignal, {
          shouldPersist: (show: Show) => show.ids.trakt === libraryShow.ids.trakt,
        }),
      );
      TestBed.tick();
      await Promise.resolve();

      httpMock
        .expectOne('https://api.themoviedb.org/3/tv/501')
        .flush({ ...tmdbShow, id: 501, name: 'Library Show' });
      httpMock
        .expectOne('https://api.themoviedb.org/3/tv/502')
        .flush({ ...tmdbShow, id: 502, name: 'Surfed Show' });
      await vi.waitFor(() => {
        expect(queries()[0].data()?.id).toBe(501);
        expect(queries()[1].data()?.id).toBe(502);
        expect(queries()[2].data()?.id).toBe(503);
      });

      const cache = queryClient.getQueryCache();
      const libraryQuery = cache.find({
        queryKey: queryKeys.tmdbShow(501, 'en-US'),
        exact: true,
      })!;
      const surfedQuery = cache.find({
        queryKey: queryKeys.tmdbShow(502, 'en-US'),
        exact: true,
      })!;
      const alreadyPersistedQuery = cache.find({
        queryKey: queryKeys.tmdbShow(503, 'en-US'),
        exact: true,
      })!;

      expect(shouldDehydrateQuery(libraryQuery)).toBe(true);
      expect(shouldDehydrateQuery(surfedQuery)).toBe(false);
      expect(surfedQuery.gcTime).toBeLessThan(TIER_2_GC_TIME);
      expect(shouldDehydrateQuery(alreadyPersistedQuery)).toBe(true);

      await service.ensureTmdbShow(surfedShow, 'en-US');
      httpMock.expectNone('https://api.themoviedb.org/3/tv/502');
      expect(shouldDehydrateQuery(surfedQuery)).toBe(true);
    });

    it('disarms the discovery GC timer when promoting an observerless surfed show and notifies cache subscribers on option upgrade', async () => {
      vi.useFakeTimers();
      try {
        const surfedShow: Show = {
          ...mockShow,
          title: 'Promoted Show',
          ids: { trakt: 14, slug: 'promoted-show', tmdb: 504 },
        };
        const libraryLaterShow: Show = {
          ...mockShow,
          title: 'Added Later Show',
          ids: { trakt: 15, slug: 'added-later-show', tmdb: 505 },
        };

        const showsSignal = signal<Show[]>([surfedShow, libraryLaterShow]);
        const persistSet = signal<ReadonlySet<number>>(new Set());
        const queries = TestBed.runInInjectionContext(() =>
          service.getTmdbShowQueries(showsSignal, {
            shouldPersist: (show: Show) => persistSet().has(show.ids.trakt),
          }),
        );
        TestBed.tick();
        await Promise.resolve();

        httpMock
          .expectOne('https://api.themoviedb.org/3/tv/504')
          .flush({ ...tmdbShow, id: 504, name: 'Promoted Show' });
        httpMock
          .expectOne('https://api.themoviedb.org/3/tv/505')
          .flush({ ...tmdbShow, id: 505, name: 'Added Later Show' });
        await vi.advanceTimersByTimeAsync(0);
        expect(queries()[0].data()?.id).toBe(504);
        expect(queries()[1].data()?.id).toBe(505);

        // Removing surfedShow from the People page unmounts its observer and arms DISCOVERY_GC_TIME.
        showsSignal.set([libraryLaterShow]);
        TestBed.tick();
        await vi.advanceTimersByTimeAsync(0);

        // Promoting without an observer (e.g. Show page detail load or ensureTmdbShow) must disarm GC.
        await service.ensureTmdbShow(surfedShow, 'en-US');
        await vi.advanceTimersByTimeAsync(DISCOVERY_GC_TIME + 1000);

        const promotedQuery = queryClient
          .getQueryCache()
          .find({ queryKey: queryKeys.tmdbShow(504, 'en-US'), exact: true });
        expect(promotedQuery?.state.data).toEqual({ ...tmdbShow, id: 504, name: 'Promoted Show' });
        expect(promotedQuery && shouldDehydrateQuery(promotedQuery)).toBe(true);

        // Upgrading via shouldPersist flipping true emits an 'updated' event so IndexedDB dehydrates.
        const updatedKeys: unknown[][] = [];
        const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
          if (event.type === 'updated') {
            updatedKeys.push([...event.query.queryKey]);
          }
        });
        try {
          persistSet.set(new Set([libraryLaterShow.ids.trakt]));
          TestBed.tick();
          await vi.advanceTimersByTimeAsync(0);

          const upgradedQuery = queryClient
            .getQueryCache()
            .find({ queryKey: queryKeys.tmdbShow(505, 'en-US'), exact: true })!;
          expect(shouldDehydrateQuery(upgradedQuery)).toBe(true);
          expect(updatedKeys).toContainEqual([...queryKeys.tmdbShow(505, 'en-US')]);
        } finally {
          unsubscribe();
        }
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
