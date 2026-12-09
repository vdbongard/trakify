import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { firstValueFrom } from 'rxjs';
import { EpisodeService } from './episode.service';
import { ShowService } from './show.service';
import { SeasonService } from './season.service';
import { ListService } from '../../lists/data/list.service';
import { ConfigService } from '@services/config.service';
import { TIER_2_GC_TIME } from '@shared/query-persistence';
import { queryKeys } from '@shared/query-keys';
import { mockShow } from '@shared/mocks/mockShow';
import { resetRateLimit } from '@operator/rateLimit';
import { LanguageShort } from '@type/Config';
import type { Episode, EpisodeFull, SeasonProgress, ShowProgress } from '@type/Trakt';

describe('EpisodeService', () => {
  let service: EpisodeService;
  let httpTesting: HttpTestingController;
  let queryClient: QueryClient;
  let showService: ShowService;
  let listService: ListService;
  let configService: ConfigService;
  let seasonService: SeasonService;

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
    httpTesting = TestBed.inject(HttpTestingController);
    showService = TestBed.inject(ShowService);
    listService = TestBed.inject(ListService);
    configService = TestBed.inject(ConfigService);
    seasonService = TestBed.inject(SeasonService);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  describe('episodeQueryOptions', () => {
    it('configures Tier 2 persistence for visited Episodes and fetches without writing localStorage', async () => {
      const options = service.episodeQueryOptions(showId, 1, 2);

      expect(options.queryKey).toEqual(queryKeys.episode(showId, 1, 2));
      expect(options.enabled).toBe(true);
      expect(options.staleTime).toBe(Infinity);
      expect(options.gcTime).toBe(TIER_2_GC_TIME);
      expect(options.refetchOnWindowFocus).toBe(false);
      expect(options.meta).toEqual({ persist: true });

      const promise = queryClient.fetchQuery(options);
      await Promise.resolve();
      const req = httpTesting.expectOne(
        `https://api.trakt.tv/shows/${showId}/seasons/1/episodes/2?extended=full`,
      );
      req.flush({ ...episode2Full, extraField: 'stripped' });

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

      const pilotOptions = service.episodeQueryOptions(showId, 1, 1);
      const secondOptions = service.episodeQueryOptions(showId, 1, 2);

      expect(pilotOptions.gcTime).toBe(Infinity);
      expect(pilotOptions.meta).toEqual({ persist: true, tier: 1 });
      expect(secondOptions.gcTime).toBe(TIER_2_GC_TIME);
      expect(secondOptions.meta).toEqual({ persist: true });
    });

    it('preserves Tier 1 metadata on an already-cached Watchlist S1E1 query', () => {
      queryClient.setQueryData(queryKeys.episode(showId, 1, 1), episodeFull);
      const query = queryClient.getQueryCache().find({ queryKey: queryKeys.episode(showId, 1, 1) });
      query?.setOptions({ ...query.options, gcTime: Infinity, meta: { persist: true, tier: 1 } });

      const options = service.episodeQueryOptions(showId, 1, 1);

      expect(options.gcTime).toBe(Infinity);
      expect(options.meta).toEqual({ persist: true, tier: 1 });
    });

    it('warms Episode translation during queryFn while storing raw untranslated Episode data', async () => {
      configService.setLanguage(LanguageShort.DE_DE);

      const promise = queryClient.fetchQuery(service.episodeQueryOptions(showId, 1, 2));
      await Promise.resolve();
      const episodeReq = httpTesting.expectOne(
        `https://api.trakt.tv/shows/${showId}/seasons/1/episodes/2?extended=full`,
      );
      const translationReq = httpTesting.expectOne(
        `https://api.trakt.tv/shows/${showId}/seasons/1/episodes/2/translations/de`,
      );
      episodeReq.flush(episode2Full);
      translationReq.flush([{ title: 'Folge 2' }]);

      const raw = await promise;
      expect(raw.title).toBe('Episode 2');
      expect(service.translateEpisode(mockShow, raw)?.title).toBe('Folge 2');

      configService.setLanguage(LanguageShort.EN_US);
      expect(service.translateEpisode(mockShow, raw)?.title).toBe('Episode 2');
    });

    it('disables the query when ids or numbers are missing or NaN and does not retry 404s', () => {
      expect(service.episodeQueryOptions(undefined, 1, 1).enabled).toBe(false);
      expect(service.episodeQueryOptions(showId, Number.NaN, 1).enabled).toBe(false);
      expect(service.episodeQueryOptions(showId, 1, Number.NaN).enabled).toBe(false);

      queryClient.setDefaultOptions({ queries: { retry: 3 } });
      const options = service.episodeQueryOptions(showId, 1, 1);
      expect(options.retry(0, new HttpErrorResponse({ status: 404 }) as unknown as Error)).toBe(
        false,
      );
      expect(options.retry(0, new HttpErrorResponse({ status: 500 }) as unknown as Error)).toBe(
        true,
      );
    });
  });

  describe('syncEpisode', () => {
    it('promotes an already-cached Tier 2 S1E1 Episode to Tier 1 without refetching', async () => {
      const visitedFetch = queryClient.fetchQuery(service.episodeQueryOptions(showId, 1, 1));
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

    it('tolerates 404 responses without throwing (ADR 0003)', async () => {
      const syncPromise = service.syncEpisode(showId, 1, 1, { tier: 1 });
      await Promise.resolve();
      httpTesting
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/1?extended=full`)
        .flush('Not Found', { status: 404, statusText: 'Not Found' });

      await expect(syncPromise).resolves.toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.episode(showId, 1, 1))).toBeUndefined();
    });
  });

  describe('fetchEpisode', () => {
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

  describe('addMissingShowProgress', () => {
    it('delegates aired-entry reconciliation to ShowService using cached episodes', () => {
      const reconcileSpy = vi.spyOn(showService, 'reconcileAiredEntries');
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
  });

  describe('fetchEpisodesFromShow', () => {
    it('returns episodes grouped by season number', async () => {
      const tmdbShow = {
        seasons: [{ season_number: 1 }, { season_number: 2 }],
      } as never;
      vi.spyOn(seasonService, 'getSeasonEpisodes').mockResolvedValue([episodeFull]);

      const grouped = await service.fetchEpisodesFromShow(tmdbShow, mockShow);

      expect(grouped['1']?.length).toBe(1);
      expect(grouped['2']?.length).toBe(1);
    });
  });

  describe('fetchCalendar', () => {
    it('calls calendar endpoint with date and days', async () => {
      const promise = service.fetchCalendar(14, '2025-01-01');
      httpTesting.expectOne('https://api.trakt.tv/calendars/my/shows/2025-01-01/14').flush([]);

      await expect(promise).resolves.toEqual([]);
    });
  });

  describe('addEpisode and removeEpisode', () => {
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

      const req = httpTesting.expectOne('https://api.trakt.tv/sync/history');
      req.flush({ not_found: { episodes: [] } });

      await expect(firstValueFrom(response$)).resolves.toEqual({ not_found: { episodes: [] } });
    });
  });
});
