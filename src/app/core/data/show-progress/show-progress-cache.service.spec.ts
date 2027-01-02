import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { resetRateLimit } from '@core/http/rate-limit';
import { queryKeys } from '@core/query/query-keys';
import { mockShow } from '@shared/mocks/mockShow';
import type { ShowsProgressOverviewMap } from '@type/ShowProgress';
import type { Episode } from '@type/trakt/episode';
import type { ShowProgress, ShowProgressCompact } from '@type/trakt/progress';
import type { Show } from '@type/trakt/show';
import { ShowProgressCacheService } from './show-progress-cache.service';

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

describe('ShowProgressCacheService', () => {
  let service: ShowProgressCacheService;
  let httpMock: HttpTestingController;
  let queryClient: QueryClient;

  beforeEach(() => {
    resetRateLimit();
    localStorage.clear();
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
      ],
    });

    service = TestBed.inject(ShowProgressCacheService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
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
});
