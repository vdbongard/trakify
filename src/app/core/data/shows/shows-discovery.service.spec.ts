import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { DISCOVERY_STALE_TIME, TIER_2_GC_TIME } from '@constants';
import { ConfigService } from '@core/config/config.service';
import { QueryPersistenceService } from '@core/query/query-persistence.service';
import { queryKeys } from '@core/query/query-keys';
import { mockShow } from '@shared/mocks/mockShow';
import type { ShowWithMeta } from '@type/Chip';
import type { ShowWatchedOrPlayedAll } from '@type/trakt/discovery';
import type { Show } from '@type/trakt/show';
import { ShowDiscoveryApiService } from './show-discovery.api.service';
import { ShowsDiscoveryService } from './shows-discovery.service';

describe('ShowsDiscoveryService', () => {
  let service: ShowsDiscoveryService;
  let apiMock: {
    fetchSearchForShows: ReturnType<typeof vi.fn>;
    fetchWatchedShows: ReturnType<typeof vi.fn>;
    fetchAnticipatedShows: ReturnType<typeof vi.fn>;
    fetchTrendingShows: ReturnType<typeof vi.fn>;
    fetchPopularShows: ReturnType<typeof vi.fn>;
    fetchRecommendedShows: ReturnType<typeof vi.fn>;
    fetchPlayedShows: ReturnType<typeof vi.fn>;
  };

  const watcherCountKey = 'watcher_count';
  const playCountKey = 'play_count';
  const listCountKey = 'list_count';
  const userCountKey = 'user_count';

  const makeShow = (id: number, title: string): Show => ({
    ...mockShow,
    title,
    ids: {
      ...mockShow.ids,
      trakt: id,
      slug: `show-${id}`,
      tmdb: id,
      tvdb: id,
      tvrage: id,
      imdb: `tt${id}`,
    },
  });

  beforeEach(() => {
    apiMock = {
      fetchSearchForShows: vi.fn(() => Promise.resolve([])),
      fetchWatchedShows: vi.fn(() => Promise.resolve([])),
      fetchAnticipatedShows: vi.fn(() => Promise.resolve([])),
      fetchTrendingShows: vi.fn(() => Promise.resolve([])),
      fetchPopularShows: vi.fn(() => Promise.resolve([])),
      fetchRecommendedShows: vi.fn(() => Promise.resolve([])),
      fetchPlayedShows: vi.fn(() => Promise.resolve([])),
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
        ),
        { provide: ShowDiscoveryApiService, useValue: apiMock },
        {
          provide: ConfigService,
          useValue: { config: { signal: signal({ language: 'en-US' }) } },
        },
      ],
    });

    service = TestBed.inject(ShowsDiscoveryService);
  });

  it('returns watched show meta only when watcher count exists', () => {
    const withCount = { [watcherCountKey]: 1234 } as ShowWatchedOrPlayedAll;
    const withoutCount = { [watcherCountKey]: null } as ShowWatchedOrPlayedAll;

    expect(service.getWatchedShowMeta(withCount)).toEqual([{ name: '1,234 watched' }]);
    expect(service.getWatchedShowMeta(withoutCount)).toEqual([]);
  });

  it('returns played show meta only when play count exists', () => {
    const withCount = { [playCountKey]: 90 } as ShowWatchedOrPlayedAll;
    const withoutCount = { [playCountKey]: null } as ShowWatchedOrPlayedAll;

    expect(service.getPlayedShowMeta(withCount)).toEqual([{ name: '90 played' }]);
    expect(service.getPlayedShowMeta(withoutCount)).toEqual([]);
  });

  it('creates anticipated, trending and recommended meta labels', () => {
    const anticipatedMeta = service.getAnticipatedShowMeta({
      [listCountKey]: 1234,
      show: { ...makeShow(1, 'Show'), first_aired: '2020-01-02' },
    } as never);
    const trendingMeta = service.getTrendingShowMeta({ watchers: 55 } as never);
    const recommendedMeta = service.getRecommendedShowMeta({ [userCountKey]: 8 } as never);

    expect(anticipatedMeta[0]?.name).toContain('1,234 lists');
    expect(anticipatedMeta[0]?.name).toContain('2. Jan. 2020');
    expect(trendingMeta).toEqual([{ name: '55 watchers' }]);
    expect(recommendedMeta).toEqual([{ name: 'Score 8' }]);
  });

  it('formats numbers and dates with configured locale rules', () => {
    expect(service.formatNumber(12345)).toBe('12,345');
    expect(service.formatDate('2020-01-02')).toBe('2. Jan. 2020');
    expect(service.formatDate(undefined)).toBe('');
    expect(service.formatDate(null)).toBe('');
  });

  it('fetch wrappers map result arrays into show with meta shape', async () => {
    const watchedShow = { [watcherCountKey]: 42, show: makeShow(1, 'A') };
    const anticipatedShow = {
      [listCountKey]: 4,
      show: { ...makeShow(2, 'B'), first_aired: '2020-01-01' },
    };
    const trendingShow = { watchers: 12, show: makeShow(3, 'C') };
    const recommendedShow = { [userCountKey]: 6, show: makeShow(4, 'D') };
    const playedShow = { [playCountKey]: 33, show: makeShow(5, 'E') };

    apiMock.fetchWatchedShows.mockResolvedValue([watchedShow]);
    apiMock.fetchAnticipatedShows.mockResolvedValue([anticipatedShow]);
    apiMock.fetchTrendingShows.mockResolvedValue([trendingShow]);
    apiMock.fetchPopularShows.mockResolvedValue([makeShow(6, 'F')]);
    apiMock.fetchRecommendedShows.mockResolvedValue([recommendedShow]);
    apiMock.fetchPlayedShows.mockResolvedValue([playedShow]);

    const watched = await service.fetchWatchedShows('weekly', 2);
    const anticipated = await service.fetchAnticipatedShows(3);
    const trending = await service.fetchTrendingShows(4);
    const popular = await service.fetchPopularShows(5);
    const recommended = await service.fetchRecommendedShows(6);
    const played = await service.fetchPlayedShows('weekly', 7);

    expect(apiMock.fetchWatchedShows).toHaveBeenCalledWith('weekly', 2, 20);
    expect(apiMock.fetchAnticipatedShows).toHaveBeenCalledWith(3, 20);
    expect(apiMock.fetchTrendingShows).toHaveBeenCalledWith(4, 20);
    expect(apiMock.fetchPopularShows).toHaveBeenCalledWith(5, 20);
    expect(apiMock.fetchRecommendedShows).toHaveBeenCalledWith(6, 20);
    expect(apiMock.fetchPlayedShows).toHaveBeenCalledWith('weekly', 7, 20);
    expect(watched[0]?.meta?.[0]?.name).toContain('watched');
    expect(anticipated[0]?.meta?.[0]?.name).toContain('lists');
    expect(trending[0]?.meta?.[0]?.name).toContain('watchers');
    expect(popular[0]?.meta).toEqual([]);
    expect(recommended[0]?.meta).toEqual([{ name: 'Score 6' }]);
    expect(played[0]?.meta?.[0]?.name).toContain('played');
  });

  it('searchForShow delegates to show discovery API', async () => {
    const result: ShowWithMeta[] = [{ show: makeShow(99, 'Search') }];
    apiMock.fetchSearchForShows.mockResolvedValue(result);

    const response = await service.searchForShow('search', 1);

    expect(apiMock.fetchSearchForShows).toHaveBeenCalledWith('search', 1, 20);
    expect(response).toEqual(result);
  });

  describe('weekly query options and prefetching', () => {
    let queryClient: QueryClient;
    let realService: ShowsDiscoveryService;
    let realApi: ShowDiscoveryApiService;

    beforeEach(() => {
      TestBed.resetTestingModule();
      queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideTanStackQuery(() => queryClient),
          {
            provide: ConfigService,
            useValue: { config: { signal: signal({ language: 'en-US' }) } },
          },
        ],
      });
      realService = TestBed.inject(ShowsDiscoveryService);
      realApi = TestBed.inject(ShowDiscoveryApiService);
    });

    it('configures Tier 2 persistence and staleTime for weekly watched shows', () => {
      const options = realService.watchedShowsQueryOptions(true);

      expect(options.queryKey).toEqual(queryKeys.watchedShows());
      expect(options.enabled).toBe(true);
      expect(options.staleTime).toBe(DISCOVERY_STALE_TIME);
      expect(options.gcTime).toBe(TIER_2_GC_TIME);
      expect(options.refetchOnWindowFocus).toBe(false);
      expect(options.meta).toEqual({ persist: true });
    });

    it('prefetches weekly shows page 1 into QueryClient and skips refetch while fresh', async () => {
      const fetchSpy = vi
        .spyOn(realApi, 'fetchWatchedShows')
        .mockResolvedValue([{ [watcherCountKey]: 500, show: makeShow(1, 'Weekly Hit') }] as never);

      await realService.prefetchWeeklyShows();
      await realService.prefetchWeeklyShows();

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy).toHaveBeenCalledWith('weekly', 1, 20);
      expect(queryClient.getQueryData(queryKeys.watchedShows())).toEqual({
        pages: [
          [
            expect.objectContaining({
              show: expect.objectContaining({ title: 'Weekly Hit' }),
              meta: [{ name: '500 watched' }],
            }),
          ],
        ],
        pageParams: [1],
      });
    });
    it('waits for IndexedDB restoration before prefetching so restored fresh weekly shows skip network fetches', async () => {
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
          {
            provide: ConfigService,
            useValue: { config: { signal: signal({ language: 'en-US' }) } },
          },
        ],
      });
      const restoringService = TestBed.inject(ShowsDiscoveryService);
      const restoringApi = TestBed.inject(ShowDiscoveryApiService);
      const fetchSpy = vi.spyOn(restoringApi, 'fetchWatchedShows').mockResolvedValue([]);

      const prefetchPromise = restoringService.prefetchWeeklyShows();
      await Promise.resolve();
      expect(fetchSpy).not.toHaveBeenCalled();

      restoringClient.setQueryData(queryKeys.watchedShows(), {
        pages: [[{ show: makeShow(99, 'Restored Hit'), meta: [] }]],
        pageParams: [1],
      });
      resolveRestored();
      await prefetchPromise;

      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });
});
