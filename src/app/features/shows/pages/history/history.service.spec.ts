import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { HistoryService } from './history.service';
import { HistoryApiService } from './history.api.service';
import { invalidateHistoryQuery } from '@core/data/episodes/history-cache.helpers';
import { ConfigService } from '@core/config/config.service';
import { QueryPersistenceService } from '@core/query/query-persistence.service';
import { LanguageShort } from '@type/Config';
import { HISTORY_PAGE_SIZE } from '@constants';
import { queryKeys } from '@core/query/query-keys';
import { resetRateLimit } from '@core/http/rate-limit';
import type { TmdbEpisode } from '@type/tmdb/episode';
import type { TmdbShow } from '@type/tmdb/show';
import type { HistoryPlay } from '@type/trakt/show';

const tmdbShow: TmdbShow = {
  id: 1399,
  name: 'Breaking Bad',
  overview: 'Overview',
  created_by: [],
  episode_run_time: [45],
  first_air_date: '2008-01-20',
  genres: [],
  homepage: 'https://example.com',
  networks: [],
  number_of_episodes: 62,
  poster_path: '/poster.jpg',
  seasons: [],
  status: 'Ended',
  type: 'Scripted',
  vote_average: 9,
  vote_count: 1000,
};

const tmdbEpisode: TmdbEpisode = {
  id: 10,
  name: 'Breakage',
  season_number: 2,
  episode_number: 5,
  air_date: '2026-10-15',
  still_path: '/ep5.jpg',
};

const play: HistoryPlay = {
  action: 'watch',
  episode: { ids: { trakt: 10, tmdb: null }, number: 5, season: 2, title: 'Breakage' },
  id: 99,
  show: {
    ids: { trakt: 1, slug: 'breaking-bad', tmdb: 1399 },
    title: 'Breaking Bad',
    year: 2008,
  },
  type: 'episode',
  watched_at: '2026-10-15T20:15:00.000Z',
};

describe('HistoryService', () => {
  let service: HistoryService;
  let api: HistoryApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    resetRateLimit();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
        ),
      ],
    });

    service = TestBed.inject(HistoryService);
    api = TestBed.inject(HistoryApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('requests the given page of the user history', async () => {
    const plays = api.fetchPlays(2);

    const request = httpMock.expectOne(
      `https://api.trakt.tv/users/me/history/episodes?page=2&limit=${HISTORY_PAGE_SIZE}`,
    );
    expect(request.request.method).toBe('GET');

    request.flush([play]);

    await expect(plays).resolves.toEqual([play]);
  });

  it('requests nothing until a page is asked for', () => {
    httpMock.expectNone(
      `https://api.trakt.tv/users/me/history/episodes?page=1&limit=${HISTORY_PAGE_SIZE}`,
    );
  });

  it('configures playsQueryOptions for Tier 1 persistence', () => {
    const options = api.playsQueryOptions();

    expect(options.queryKey).toEqual(queryKeys.history());
    expect(options.staleTime).toBe(Infinity);
    expect(options.gcTime).toBe(Infinity);
    expect(options.refetchOnWindowFocus).toBe(false);
    expect(options.meta).toEqual({ persist: true });
  });

  it('trims multi-page History to page 1 and invalidates without fetching when uncached', () => {
    const queryClient = TestBed.inject(QueryClient);

    invalidateHistoryQuery(queryClient);
    expect(queryClient.getQueryData(queryKeys.history())).toBeUndefined();

    const page2Play = { ...play, id: 100 };
    queryClient.setQueryData(queryKeys.history(), {
      pages: [[play], [page2Play]],
      pageParams: [1, 2],
    });

    invalidateHistoryQuery(queryClient);

    expect(queryClient.getQueryData(queryKeys.history())).toEqual({
      pages: [[play]],
      pageParams: [1],
    });
    expect(queryClient.getQueryState(queryKeys.history())?.isInvalidated).toBe(true);
  });

  describe('warming a page', () => {
    it("warms translations and TMDB metadata for the page's Shows and Episodes once each before resolving", async () => {
      TestBed.inject(ConfigService).config.signal().language = LanguageShort.DE_DE;

      const rewatch = { ...play, id: 100 };
      const otherShow: HistoryPlay = {
        ...play,
        id: 101,
        show: {
          ...play.show,
          ids: { ...play.show.ids, trakt: 2, slug: 'the-wire', tmdb: 1438 },
        },
      };
      vi.spyOn(api, 'fetchPlays').mockResolvedValue([play, rewatch, otherShow]);

      const queryClient = TestBed.inject(QueryClient);
      const playsPromise = queryClient
        .infiniteQuery(api.playsQueryOptions())
        .then((data) => data.pages[0]);

      await vi.waitFor(() => {
        httpMock
          .expectOne('https://api.trakt.tv/shows/1/translations/de')
          .flush([{ title: 'Breaking Bad (DE)' }]);
        httpMock
          .expectOne('https://api.trakt.tv/shows/2/translations/de')
          .flush([{ title: 'The Wire (DE)' }]);
        httpMock
          .expectOne('https://api.trakt.tv/shows/1/seasons/2/episodes/5/translations/de')
          .flush([{ title: 'Bruch (DE)' }]);
        httpMock
          .expectOne('https://api.trakt.tv/shows/2/seasons/2/episodes/5/translations/de')
          .flush([{ title: 'Folge 5 (DE)' }]);
        httpMock.expectOne('https://api.themoviedb.org/3/tv/1399').flush(tmdbShow);
        httpMock
          .expectOne('https://api.themoviedb.org/3/tv/1438')
          .flush({ ...tmdbShow, id: 1438, name: 'The Wire' });
        httpMock
          .expectOne('https://api.themoviedb.org/3/tv/1399/season/2/episode/5')
          .flush(tmdbEpisode);
        httpMock
          .expectOne('https://api.themoviedb.org/3/tv/1438/season/2/episode/5')
          .flush({ ...tmdbEpisode, id: 20, still_path: '/wire.jpg' });
      });

      const plays = await playsPromise;

      expect(plays).toEqual([play, rewatch, otherShow]);

      expect(queryClient.getQueryData(queryKeys.showTranslation(1, LanguageShort.DE_DE))).toEqual({
        title: 'Breaking Bad (DE)',
      });
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(1, 2, 5, LanguageShort.DE_DE)),
      ).toEqual({ title: 'Bruch (DE)' });
      expect(queryClient.getQueryData(queryKeys.tmdbShow(1399, LanguageShort.DE_DE))).toMatchObject(
        { name: 'Breaking Bad (DE)' },
      );
      expect(queryClient.getQueryData(queryKeys.tmdbEpisode(1399, 2, 5))).toEqual(tmdbEpisode);
    });

    it('leaves translations alone when the viewer reads English and still warms TMDB metadata', async () => {
      vi.spyOn(api, 'fetchPlays').mockResolvedValue([play]);

      const queryClient = TestBed.inject(QueryClient);
      const playsPromise = queryClient.infiniteQuery(api.playsQueryOptions());

      await vi.waitFor(() => {
        httpMock.expectOne('https://api.themoviedb.org/3/tv/1399').flush(tmdbShow);
        httpMock
          .expectOne('https://api.themoviedb.org/3/tv/1399/season/2/episode/5')
          .flush(tmdbEpisode);
      });

      await playsPromise;
    });

    it('resolves the page even when TMDB lookups fail with 404', async () => {
      vi.spyOn(api, 'fetchPlays').mockResolvedValue([play]);

      const queryClient = TestBed.inject(QueryClient);
      const playsPromise = queryClient
        .infiniteQuery(api.playsQueryOptions())
        .then((data) => data.pages[0]);

      await vi.waitFor(() => {
        httpMock
          .expectOne('https://api.themoviedb.org/3/tv/1399')
          .flush({}, { status: 404, statusText: 'Not Found' });
        httpMock
          .expectOne('https://api.themoviedb.org/3/tv/1399/season/2/episode/5')
          .flush({}, { status: 404, statusText: 'Not Found' });
      });

      await expect(playsPromise).resolves.toEqual([play]);
    });
  });

  describe('warmFirstPage', () => {
    it('reads the first page of Plays and warms Show and Episode artwork for each Play', async () => {
      const rewatch = { ...play, id: 100 };
      const nextEpisode: HistoryPlay = {
        ...play,
        id: 101,
        episode: { ids: { trakt: 11, tmdb: null }, number: 6, season: 2, title: 'Buyout' },
      };
      vi.spyOn(api, 'fetchPlays').mockResolvedValue([play, rewatch, nextEpisode]);

      const warmPromise = service.warmFirstPage('en-US');

      await vi.waitFor(() => {
        httpMock.expectOne('https://api.themoviedb.org/3/tv/1399').flush(tmdbShow);
        const episode5Request = httpMock.expectOne(
          'https://api.themoviedb.org/3/tv/1399/season/2/episode/5',
        );
        const episode6Request = httpMock.expectOne(
          'https://api.themoviedb.org/3/tv/1399/season/2/episode/6',
        );
        episode5Request.flush(tmdbEpisode);
        episode6Request.flush({
          id: 11,
          name: 'Buyout',
          season_number: 2,
          episode_number: 6,
          air_date: '2026-10-22',
          still_path: '/ep6.jpg',
        } satisfies TmdbEpisode);
      });

      await warmPromise;

      expect(api.fetchPlays).toHaveBeenCalledTimes(1);
      expect(api.fetchPlays).toHaveBeenCalledWith(1);
    });

    it('gives up on a slow network rather than hold the navigation', async () => {
      vi.useFakeTimers();
      try {
        vi.spyOn(api, 'fetchPlays').mockReturnValue(new Promise<HistoryPlay[]>(() => undefined));

        const warmPromise = service.warmFirstPage('en-US');
        await vi.advanceTimersByTimeAsync(500);

        await expect(warmPromise).resolves.toBeUndefined();
      } finally {
        vi.useRealTimers();
      }
    });

    it('resolves without failing when the Plays cannot be read', async () => {
      vi.spyOn(api, 'fetchPlays').mockRejectedValue(new Error('offline'));

      await expect(service.warmFirstPage('en-US')).resolves.toBeUndefined();
    });
  });

  describe('prefetchFirstPage', () => {
    it('prefetches History page 1 without redundant warmPlaysMetadata calls and deduplicates concurrent prefetches', async () => {
      const fetchPlaysSpy = vi.spyOn(api, 'fetchPlays').mockResolvedValue([play]);
      const warmSpy = vi.spyOn(api, 'warmPlaysMetadata').mockResolvedValue();

      await Promise.all([service.prefetchFirstPage(), service.prefetchFirstPage()]);

      expect(fetchPlaysSpy).toHaveBeenCalledTimes(1);
      expect(fetchPlaysSpy).toHaveBeenCalledWith(1);
      expect(warmSpy).toHaveBeenCalledTimes(1);
      expect(warmSpy).toHaveBeenCalledWith([play]);

      await service.prefetchFirstPage();
      expect(fetchPlaysSpy).toHaveBeenCalledTimes(1);
    });

    it('refetches invalidated History page 1 on prefetch', async () => {
      const queryClient = TestBed.inject(QueryClient);
      queryClient.setQueryData(queryKeys.history(), { pages: [[play]], pageParams: [1] });
      invalidateHistoryQuery(queryClient);

      const newPlay: HistoryPlay = { ...play, id: 105 };
      const fetchPlaysSpy = vi.spyOn(api, 'fetchPlays').mockResolvedValue([newPlay]);
      vi.spyOn(api, 'warmPlaysMetadata').mockResolvedValue();

      await service.prefetchFirstPage();

      expect(fetchPlaysSpy).toHaveBeenCalledTimes(1);
      expect(queryClient.getQueryData(queryKeys.history())).toEqual({
        pages: [[newPlay]],
        pageParams: [1],
      });
    });

    it('waits for IndexedDB restoration before prefetching and skips fetch when restored History is fresh', async () => {
      let resolveRestored!: () => void;
      const restoredPromise = new Promise<void>((resolve) => {
        resolveRestored = resolve;
      });

      TestBed.resetTestingModule();
      const restoringClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideTanStackQuery(() => restoringClient),
          {
            provide: QueryPersistenceService,
            useValue: { whenRestored: (): Promise<void> => restoredPromise },
          },
        ],
      });

      const restoringService = TestBed.inject(HistoryService);
      const restoringApi = TestBed.inject(HistoryApiService);
      httpMock = TestBed.inject(HttpTestingController);
      const fetchPlaysSpy = vi.spyOn(restoringApi, 'fetchPlays').mockResolvedValue([]);
      const warmSpy = vi.spyOn(restoringApi, 'warmPlaysMetadata').mockResolvedValue();

      const prefetchPromise = restoringService.prefetchFirstPage();
      await Promise.resolve();
      expect(fetchPlaysSpy).not.toHaveBeenCalled();

      restoringClient.setQueryData(queryKeys.history(), { pages: [[play]], pageParams: [1] });
      resolveRestored();
      await prefetchPromise;

      expect(fetchPlaysSpy).not.toHaveBeenCalled();
      expect(warmSpy).toHaveBeenCalledWith([play]);
    });
  });
});
