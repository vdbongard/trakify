import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { type InfiniteData, provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { EMPTY } from 'rxjs';
import { ExecuteService } from './execute.service';
import { ConfigService } from '@core/config/config.service';
import { DialogService } from '@shared/dialogs/dialog.service';
import { SyncService } from '@core/sync/sync.service';
import { ShowService } from '@core/data/shows/show.service';
import { ShowProgressCacheService } from '@core/data/show-progress/show-progress-cache.service';
import type { ShowsProgressOverviewMap } from '@type/ShowProgress';
import { ListService } from '@core/data/lists/list.service';
import { queryKeys } from '@core/query/query-keys';
import { API } from '@core/http/api';
import { mockShow } from '@shared/mocks/mockShow';
import { resetRateLimit } from '@core/http/rate-limit';
import type { Episode } from '@type/trakt/episode';
import type { ShowProgress } from '@type/trakt/progress';
import type { HistoryPlay, Show, ShowWatched } from '@type/trakt/show';

function makeShow(traktId: number, tmdbId: number | null = traktId * 10): Show {
  return {
    ...mockShow,
    title: `Show ${traktId}`,
    ids: {
      ...mockShow.ids,
      trakt: traktId,
      slug: `show-${traktId}`,
      tmdb: tmdbId,
    },
  };
}

function makeEpisode(
  traktId: number,
  season: number,
  number: number,
  title = `Ep ${number}`,
): Episode {
  return {
    ids: { trakt: traktId },
    season,
    number,
    title,
  };
}

function makeShowProgress(nextEpisode: Episode | null, completed = 1): ShowProgress {
  return {
    aired: 3,
    completed,
    last_episode: null,
    last_watched_at: '2026-01-01T00:00:00.000Z',
    next_episode: nextEpisode,
    reset_at: null,
    seasons: [
      {
        number: 1,
        aired: 3,
        completed,
        title: 'Season 1',
        episodes: [
          {
            number: 1,
            completed: completed >= 1,
            last_watched_at: completed >= 1 ? '2026-01-01T00:00:00.000Z' : null,
          },
          {
            number: 2,
            completed: completed >= 2,
            last_watched_at: completed >= 2 ? '2026-01-02T00:00:00.000Z' : null,
          },
          {
            number: 3,
            completed: completed >= 3,
            last_watched_at: completed >= 3 ? '2026-01-03T00:00:00.000Z' : null,
          },
        ],
      },
    ],
  };
}

describe('ExecuteService (integration with real QueryClient & HttpTestingController)', () => {
  let service: ExecuteService;
  let queryClient: QueryClient;
  let httpMock: HttpTestingController;
  let showService: ShowService;
  let showProgressCache: ShowProgressCacheService;
  let listService: ListService;
  let snackBarMock: { open: ReturnType<typeof vi.fn> };
  let dialogServiceMock: { confirm: ReturnType<typeof vi.fn> };
  let syncServiceMock: {
    syncNew: ReturnType<typeof vi.fn>;
    syncShowTranslation: ReturnType<typeof vi.fn>;
    syncEpisode: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    resetRateLimit();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

    snackBarMock = {
      open: vi.fn(() => ({
        dismiss: vi.fn(),
        onAction: vi.fn(() => EMPTY),
      })),
    };

    dialogServiceMock = {
      confirm: vi.fn(async () => true),
    };

    syncServiceMock = {
      syncNew: vi.fn(async () => undefined),
      syncShowTranslation: vi.fn(async () => undefined),
      syncEpisode: vi.fn(async () => undefined),
    };

    const configServiceMock = {
      config: {
        signal: signal({ language: 'en-US' }),
      },
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
        { provide: MatSnackBar, useValue: snackBarMock },
        { provide: DialogService, useValue: dialogServiceMock },
        { provide: SyncService, useValue: syncServiceMock },
        { provide: ConfigService, useValue: configServiceMock },
      ],
    });

    service = TestBed.inject(ExecuteService);
    httpMock = TestBed.inject(HttpTestingController);
    showService = TestBed.inject(ShowService);
    showProgressCache = TestBed.inject(ShowProgressCacheService);
    listService = TestBed.inject(ListService);
  });

  afterEach(() => {
    try {
      httpMock.verify();
    } finally {
      queryClient.clear();
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it('rolls back showsProgressOverview, showProgress, showsWatched, and watchlist on Trakt HTTP 500 in addEpisode', async () => {
    const showA = makeShow(1, null);
    const showB = makeShow(2, null);
    const episode2 = makeEpisode(102, 1, 2, 'Ep 2');
    const initialDetail = makeShowProgress(episode2, 1);
    const initialOverview: ShowsProgressOverviewMap = {
      '1': {
        aired: 3,
        completed: 1,
        last_episode: null,
        last_watched_at: '2026-01-01T00:00:00.000Z',
        next_episode: episode2,
        reset_at: null,
      },
    };
    const initialWatched: ShowWatched[] = [
      {
        show: showB,
        last_watched_at: '2026-01-02T00:00:00.000Z',
        plays: 1,
        last_updated_at: '2026-01-02T00:00:00.000Z',
        reset_at: null,
        seasons: [],
      },
      {
        show: showA,
        last_watched_at: '2026-01-01T00:00:00.000Z',
        plays: 1,
        last_updated_at: '2026-01-01T00:00:00.000Z',
        reset_at: null,
        seasons: [],
      },
    ];
    const initialWatchlist = [
      {
        id: 1,
        show: showA,
        listed_at: '2026-01-01T00:00:00.000Z',
        notes: null,
        type: 'show' as const,
      },
    ];
    const initialHistory: InfiniteData<HistoryPlay[], number> = {
      pages: [[], []],
      pageParams: [1, 2],
    };

    queryClient.setQueryData(queryKeys.showsProgressOverview(), initialOverview);
    queryClient.setQueryData(queryKeys.showProgress(1), initialDetail);
    queryClient.setQueryData(queryKeys.showsWatched(), initialWatched);
    queryClient.setQueryData(queryKeys.watchlist(), initialWatchlist);
    queryClient.setQueryData(queryKeys.history(), initialHistory);

    const promise = service.addEpisode(episode2, showA);

    const request = await vi.waitFor(() => httpMock.expectOne(API.syncHistory));
    expect(queryClient.isMutating()).toBe(1);

    const optimisticDetail = showProgressCache.getCachedShowProgress(1);
    const optimisticOverview = showProgressCache.getShowProgressOverview(1);
    expect(optimisticDetail).not.toBe(initialDetail);
    expect(optimisticDetail?.completed).toBe(2);
    expect(optimisticDetail?.seasons?.[0].episodes[1].completed).toBe(true);
    expect(optimisticOverview?.completed).toBe(2);
    expect(showService.showsWatched()[0].show.ids.trakt).toBe(1);
    expect(listService.watchlist()).toHaveLength(0);

    request.flush({ error: 'server error' }, { status: 500, statusText: 'Internal Server Error' });
    const ok = await promise;

    expect(ok).toBe(false);
    expect(queryClient.isMutating()).toBe(0);
    expect(showProgressCache.getCachedShowProgress(1)).toEqual(initialDetail);
    expect(showProgressCache.getShowProgressOverview(1)).toEqual(initialOverview['1']);
    expect(showService.showsWatched().map((item) => item.show.ids.trakt)).toEqual([2, 1]);
    expect(listService.watchlist()).toEqual(initialWatchlist);
    expect(snackBarMock.open).toHaveBeenCalledWith(
      'The server is having problems. Please try again in a moment.',
      'Reload',
      { duration: 6000 },
    );
    expect(
      queryClient.getQueryData<InfiniteData<HistoryPlay[], number>>(queryKeys.history())?.pages,
    ).toHaveLength(2);
  });

  it('rolls back addEpisode when Trakt returns not_found and keeps History/Stats untouched', async () => {
    const show = makeShow(1, null);
    const episode2 = makeEpisode(102, 1, 2, 'Ep 2');
    const initialDetail = makeShowProgress(episode2, 1);
    const initialOverview: ShowsProgressOverviewMap = {
      '1': {
        aired: 3,
        completed: 1,
        last_episode: null,
        last_watched_at: '2026-01-01T00:00:00.000Z',
        next_episode: episode2,
        reset_at: null,
      },
    };
    queryClient.setQueryData(queryKeys.showsProgressOverview(), initialOverview);
    queryClient.setQueryData(queryKeys.showProgress(1), initialDetail);
    queryClient.setQueryData(queryKeys.stats(), { total: 1 });

    const promise = service.addEpisode(episode2, show);
    const request = await vi.waitFor(() => httpMock.expectOne(API.syncHistory));
    request.flush({ added: { episodes: 0 }, not_found: { episodes: [{ ids: episode2.ids }] } });
    await promise;

    expect(showProgressCache.getCachedShowProgress(1)).toEqual(initialDetail);
    expect(showProgressCache.getShowProgressOverview(1)).toEqual(initialOverview['1']);
    expect(queryClient.getQueryState(queryKeys.stats())?.isInvalidated).toBe(false);
    expect(snackBarMock.open).toHaveBeenCalledWith('Episode(s) not found (addEpisode)', 'Reload', {
      duration: 6000,
    });
  });

  it('updates optimistically with sentinel id 0, converges via TMDB lookahead, and trims History + invalidates Stats on success', async () => {
    const show = makeShow(1, 10);
    const episode2 = makeEpisode(102, 1, 2, 'Ep 2');
    const initialDetail = makeShowProgress(episode2, 1);
    const initialOverview: ShowsProgressOverviewMap = {
      '1': {
        aired: 3,
        completed: 1,
        last_episode: null,
        last_watched_at: '2026-01-01T00:00:00.000Z',
        next_episode: episode2,
        reset_at: null,
      },
    };
    const initialWatched: ShowWatched[] = [
      {
        show,
        last_watched_at: '2026-01-01T00:00:00.000Z',
        plays: 1,
        last_updated_at: '2026-01-01T00:00:00.000Z',
        reset_at: null,
        seasons: [],
      },
    ];
    queryClient.setQueryData(queryKeys.showsProgressOverview(), initialOverview);
    queryClient.setQueryData(queryKeys.showProgress(1), initialDetail);
    queryClient.setQueryData(queryKeys.showsWatched(), initialWatched);
    const tmdbEpisode3 = {
      id: 300,
      name: 'Ep 3',
      season_number: 1,
      episode_number: 3,
      overview: '',
      air_date: '2026-01-03',
      still_path: null,
      vote_average: 8,
      vote_count: 10,
      runtime: 45,
    };
    queryClient.setQueryData(queryKeys.tmdbEpisode(10, 1, 3), tmdbEpisode3);
    queryClient.setQueryData(queryKeys.tmdbSeason(10, 1), {
      id: 100,
      season_number: 1,
      episodes: [tmdbEpisode3],
    });
    queryClient.setQueryData<InfiniteData<HistoryPlay[], number>>(queryKeys.history(), {
      pages: [[], []],
      pageParams: [1, 2],
    });
    queryClient.setQueryData(queryKeys.stats(), { total: 1 });

    const promise = service.addEpisode(episode2, show);

    const nextEpisodeRequest = await vi.waitFor(() =>
      httpMock.expectOne((request) => request.url.includes('/shows/1/seasons/1/episodes/3')),
    );
    expect(showProgressCache.getCachedShowProgress(1)?.next_episode).toEqual({
      ids: { trakt: 0 },
      season: 1,
      number: 3,
      title: null,
    });
    expect(showProgressCache.getShowProgressOverview(1)?.next_episode?.ids.trakt).toBe(0);

    nextEpisodeRequest.flush({
      ids: { trakt: 103 },
      season: 1,
      number: 3,
      title: 'Ep 3',
      first_aired: '2026-01-03T00:00:00.000Z',
      overview: 'Third',
      translations: [],
    });

    const historyRequest = await vi.waitFor(() => httpMock.expectOne(API.syncHistory));
    historyRequest.flush({ added: { episodes: 1 }, not_found: { episodes: [] } });
    await promise;

    expect(showProgressCache.getCachedShowProgress(1)?.next_episode).toEqual({
      ids: { trakt: 103 },
      season: 1,
      number: 3,
      title: 'Ep 3',
    });
    expect(showProgressCache.getShowProgressOverview(1)?.next_episode?.ids.trakt).toBe(103);
    expect(
      queryClient.getQueryData<InfiniteData<HistoryPlay[], number>>(queryKeys.history())?.pages,
    ).toHaveLength(1);
    expect(queryClient.getQueryState(queryKeys.history())?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(queryKeys.stats())?.isInvalidated).toBe(true);
    expect(queryClient.getMutationCache().getAll().length).toBeGreaterThan(0);
  });

  it('rolls back removeEpisode on HTTP error and restores the previous progress', async () => {
    const show = makeShow(1, null);
    const episode1 = makeEpisode(101, 1, 1, 'Ep 1');
    const episode2 = makeEpisode(102, 1, 2, 'Ep 2');
    const initialDetail = makeShowProgress(episode2, 1);
    const initialOverview: ShowsProgressOverviewMap = {
      '1': {
        aired: 3,
        completed: 1,
        last_episode: null,
        last_watched_at: '2026-01-01T00:00:00.000Z',
        next_episode: episode2,
        reset_at: null,
      },
    };
    queryClient.setQueryData(queryKeys.showsProgressOverview(), initialOverview);
    queryClient.setQueryData(queryKeys.showProgress(1), initialDetail);

    const promise = service.removeEpisode(episode1, show);

    const request = await vi.waitFor(() => httpMock.expectOne(API.syncHistoryRemove));
    expect(showProgressCache.getCachedShowProgress(1)?.completed).toBe(0);
    expect(showProgressCache.getCachedShowProgress(1)?.next_episode).toEqual(episode1);
    expect(showProgressCache.getShowProgressOverview(1)?.completed).toBe(0);

    request.flush({ error: 'boom' }, { status: 500, statusText: 'Server Error' });
    const ok = await promise;

    expect(ok).toBe(false);
    expect(showProgressCache.getCachedShowProgress(1)).toEqual(initialDetail);
    expect(showProgressCache.getShowProgressOverview(1)).toEqual(initialOverview['1']);
  });

  it('coalesces rapid batched addEpisode clicks into one Trakt POST and rolls all of them back on error', async () => {
    vi.useFakeTimers();
    const show = makeShow(1, null);
    const episode1 = makeEpisode(101, 1, 1, 'Ep 1');
    const episode2 = makeEpisode(102, 1, 2, 'Ep 2');
    const initialDetail = makeShowProgress(episode1, 0);
    const initialOverview: ShowsProgressOverviewMap = {
      '1': {
        aired: 3,
        completed: 0,
        last_episode: null,
        last_watched_at: null,
        next_episode: episode1,
        reset_at: null,
      },
    };
    const initialWatched: ShowWatched[] = [
      {
        show,
        last_watched_at: '2026-01-01T00:00:00.000Z',
        plays: 0,
        last_updated_at: '2026-01-01T00:00:00.000Z',
        reset_at: null,
        seasons: [],
      },
    ];
    queryClient.setQueryData(queryKeys.showsProgressOverview(), initialOverview);
    queryClient.setQueryData(queryKeys.showProgress(1), initialDetail);
    queryClient.setQueryData(queryKeys.showsWatched(), initialWatched);

    const promise1 = service.addEpisodeBatched(episode1, show);
    await vi.advanceTimersByTimeAsync(0);
    expect(showProgressCache.getCachedShowProgress(1)?.completed).toBe(1);

    const promise2 = service.addEpisodeBatched(episode2, show);
    await vi.advanceTimersByTimeAsync(0);
    expect(showProgressCache.getCachedShowProgress(1)?.completed).toBe(2);
    expect(showProgressCache.getShowProgressOverview(1)?.completed).toBe(2);

    httpMock.expectNone(API.syncHistory);

    await vi.advanceTimersByTimeAsync(1000);

    const request = httpMock.expectOne(API.syncHistory);
    expect(request.request.body.episodes).toEqual([{ ids: episode1.ids }, { ids: episode2.ids }]);

    request.flush({ error: 'batch failed' }, { status: 500, statusText: 'Server Error' });
    await Promise.all([promise1, promise2]);

    expect(showProgressCache.getCachedShowProgress(1)).toEqual(initialDetail);
    expect(showProgressCache.getShowProgressOverview(1)).toEqual(initialOverview['1']);
  });

  it('coalesces rapid batched removeEpisode clicks into one Trakt POST and rolls all of them back on error', async () => {
    vi.useFakeTimers();
    const show = makeShow(1, null);
    const episode1 = makeEpisode(101, 1, 1, 'Ep 1');
    const episode2 = makeEpisode(102, 1, 2, 'Ep 2');
    const episode3 = makeEpisode(103, 1, 3, 'Ep 3');
    const initialDetail = makeShowProgress(episode3, 2);
    const initialOverview: ShowsProgressOverviewMap = {
      '1': {
        aired: 3,
        completed: 2,
        last_episode: null,
        last_watched_at: '2026-01-02T00:00:00.000Z',
        next_episode: episode3,
        reset_at: null,
      },
    };
    queryClient.setQueryData(queryKeys.showsProgressOverview(), initialOverview);
    queryClient.setQueryData(queryKeys.showProgress(1), initialDetail);

    const promise1 = service.removeEpisodeBatched(episode2, show);
    await vi.advanceTimersByTimeAsync(0);
    expect(showProgressCache.getCachedShowProgress(1)?.completed).toBe(1);

    const promise2 = service.removeEpisodeBatched(episode1, show);
    await vi.advanceTimersByTimeAsync(0);
    expect(showProgressCache.getCachedShowProgress(1)?.completed).toBe(0);

    httpMock.expectNone(API.syncHistoryRemove);

    await vi.advanceTimersByTimeAsync(1000);

    const request = httpMock.expectOne(API.syncHistoryRemove);
    expect(request.request.body.episodes).toEqual([{ ids: episode2.ids }, { ids: episode1.ids }]);

    request.flush({ error: 'remove batch failed' }, { status: 500, statusText: 'Server Error' });
    await Promise.all([promise1, promise2]);

    expect(showProgressCache.getCachedShowProgress(1)).toEqual(initialDetail);
    expect(showProgressCache.getShowProgressOverview(1)).toEqual(initialOverview['1']);
  });

  it('restores to the first mutation state when the first succeeds and an overlapping second fails on the same Show', async () => {
    const show = makeShow(1, null);
    const episode1 = makeEpisode(101, 1, 1, 'Ep 1');
    const episode2 = makeEpisode(102, 1, 2, 'Ep 2');
    const initialDetail = makeShowProgress(episode1, 0);
    const initialOverview: ShowsProgressOverviewMap = {
      '1': {
        aired: 3,
        completed: 0,
        last_episode: null,
        last_watched_at: null,
        next_episode: episode1,
        reset_at: null,
      },
    };
    queryClient.setQueryData(queryKeys.showsProgressOverview(), initialOverview);
    queryClient.setQueryData(queryKeys.showProgress(1), initialDetail);
    queryClient.setQueryData(queryKeys.showsWatched(), [
      {
        show,
        last_watched_at: '2026-01-01T00:00:00.000Z',
        plays: 0,
        last_updated_at: '2026-01-01T00:00:00.000Z',
        reset_at: null,
        seasons: [],
      },
    ]);

    const promise1 = service.addEpisode(episode1, show);
    const request1 = await vi.waitFor(() => httpMock.expectOne(API.syncHistory));
    const afterFirstDetail = showProgressCache.getCachedShowProgress(1);
    const afterFirstOverview = showProgressCache.getShowProgressOverview(1);
    expect(afterFirstDetail?.completed).toBe(1);

    const promise2 = service.addEpisode(episode2, show);
    const request2 = await vi.waitFor(() => {
      const matched = httpMock.match(API.syncHistory);
      expect(matched).toHaveLength(1);
      return matched[0];
    });
    expect(showProgressCache.getCachedShowProgress(1)?.completed).toBe(2);

    request1.flush({ added: { episodes: 1 }, not_found: { episodes: [] } });
    await promise1;
    request2.flush({ error: 'second failed' }, { status: 500, statusText: 'Server Error' });
    await promise2;

    expect(showProgressCache.getCachedShowProgress(1)).toEqual(afterFirstDetail);
    expect(showProgressCache.getShowProgressOverview(1)).toEqual(afterFirstOverview);
  });

  it('isolates rollback per Show so a failing Show A mutation does not clobber Show B in showsProgressOverview', async () => {
    const showA = makeShow(1, null);
    const showB = makeShow(2, null);
    const episodeA = makeEpisode(102, 1, 2, 'A2');
    const episodeB = makeEpisode(202, 1, 2, 'B2');

    const initialOverview: ShowsProgressOverviewMap = {
      '1': {
        aired: 3,
        completed: 1,
        last_episode: null,
        last_watched_at: '2026-01-01T00:00:00.000Z',
        next_episode: episodeA,
        reset_at: null,
      },
      '2': {
        aired: 3,
        completed: 1,
        last_episode: null,
        last_watched_at: '2026-01-01T00:00:00.000Z',
        next_episode: episodeB,
        reset_at: null,
      },
    };
    queryClient.setQueryData(queryKeys.showsProgressOverview(), initialOverview);
    queryClient.setQueryData(queryKeys.showProgress(1), makeShowProgress(episodeA, 1));
    queryClient.setQueryData(queryKeys.showProgress(2), makeShowProgress(episodeB, 1));
    queryClient.setQueryData(queryKeys.showsWatched(), [
      {
        show: showA,
        last_watched_at: '2026-01-01T00:00:00.000Z',
        plays: 1,
        last_updated_at: '2026-01-01T00:00:00.000Z',
        reset_at: null,
        seasons: [],
      },
      {
        show: showB,
        last_watched_at: '2026-01-01T00:00:00.000Z',
        plays: 1,
        last_updated_at: '2026-01-01T00:00:00.000Z',
        reset_at: null,
        seasons: [],
      },
    ]);

    const promiseA = service.addEpisode(episodeA, showA);
    const promiseB = service.addEpisode(episodeB, showB);

    const requests = await vi.waitFor(() => {
      const matched = httpMock.match(API.syncHistory);
      expect(matched).toHaveLength(2);
      return matched;
    });

    requests[1].flush({ added: { episodes: 1 }, not_found: { episodes: [] } });
    requests[0].flush({ error: 'fail A' }, { status: 500, statusText: 'Server Error' });
    await Promise.all([promiseA, promiseB]);

    expect(showProgressCache.getShowProgressOverview(1)?.completed).toBe(1);
    expect(showProgressCache.getShowProgressOverview(2)?.completed).toBe(2);
    expect(showProgressCache.getCachedShowProgress(1)?.completed).toBe(1);
    expect(showProgressCache.getCachedShowProgress(2)?.completed).toBe(2);
  });

  it('rolls back watchlist add and remove on HTTP error and not_found', async () => {
    const show = makeShow(1, null);
    const otherShow = makeShow(2, null);
    const existingItem = {
      id: 2,
      show: otherShow,
      listed_at: '2026-01-01T00:00:00.000Z',
      notes: null,
      type: 'show' as const,
    };
    queryClient.setQueryData(queryKeys.watchlist(), [existingItem]);

    const addPromise = service.addToWatchlist(show);
    const addRequest = await vi.waitFor(() => httpMock.expectOne(API.syncWatchlist));
    expect(listService.watchlist().map((item) => item.show.ids.trakt)).toEqual([2, 1]);
    addRequest.flush({ error: 'nope' }, { status: 500, statusText: 'Server Error' });
    await addPromise;
    expect(listService.watchlist()).toEqual([existingItem]);

    const removePromise = service.removeFromWatchlist(otherShow);
    const removeRequest = await vi.waitFor(() => httpMock.expectOne(API.syncWatchlistRemove));
    expect(listService.watchlist()).toEqual([]);
    removeRequest.flush({ deleted: { shows: 0 }, not_found: { shows: [{ ids: otherShow.ids }] } });
    await removePromise;
    expect(listService.watchlist()).toEqual([existingItem]);
  });

  it('rolls back addShowHidden and removeShowHidden on HTTP error and not_found', async () => {
    const show = makeShow(1, null);
    const otherShow = makeShow(2, null);
    const existingHidden = {
      hidden_at: '2026-01-01T00:00:00.000Z',
      show: otherShow,
      type: 'show' as const,
    };
    queryClient.setQueryData(queryKeys.showsHidden(), [existingHidden]);

    const hidePromise = service.addShowHidden(show);
    const hideRequest = await vi.waitFor(() => httpMock.expectOne(API.showAddHidden));
    expect(showService.showsHidden().map((item) => item.show.ids.trakt)).toEqual([2, 1]);
    hideRequest.flush({ error: 'nope' }, { status: 500, statusText: 'Server Error' });
    await hidePromise;
    expect(showService.showsHidden()).toEqual([existingHidden]);

    const unhidePromise = service.removeShowHidden(otherShow);
    const unhideRequest = await vi.waitFor(() => httpMock.expectOne(API.showRemoveHidden));
    expect(showService.showsHidden()).toEqual([]);
    unhideRequest.flush({ deleted: { shows: 0 }, not_found: { shows: [{ ids: otherShow.ids }] } });
    await unhidePromise;
    expect(showService.showsHidden()).toEqual([existingHidden]);
  });

  it('optimistically removes a list and rolls back when DELETE fails', async () => {
    const list1 = {
      name: 'Keep watching',
      ids: { trakt: 11, slug: 'keep-watching' },
    } as never;
    const list2 = {
      name: 'Favorites',
      ids: { trakt: 12, slug: 'favorites' },
    } as never;
    queryClient.setQueryData(queryKeys.lists(), [list1, list2]);

    const promise = service.removeList('keep-watching');
    const request = await vi.waitFor(() =>
      httpMock.expectOne((r) => r.method === 'DELETE' && r.url.includes('/lists/keep-watching')),
    );
    expect(listService.lists()).toEqual([list2]);

    request.flush({ error: 'nope' }, { status: 500, statusText: 'Server Error' });
    await promise;

    expect(listService.lists()).toEqual([list1, list2]);
  });

  it('invalidates the affected query when an earlier overlapping mutation fails and a later one succeeds', async () => {
    const show = makeShow(1, null);
    const episode1 = makeEpisode(101, 1, 1, 'Ep 1');
    const episode2 = makeEpisode(102, 1, 2, 'Ep 2');
    const initialDetail = makeShowProgress(episode1, 0);
    const initialOverview: ShowsProgressOverviewMap = {
      '1': {
        aired: 3,
        completed: 0,
        last_episode: null,
        last_watched_at: null,
        next_episode: episode1,
        reset_at: null,
      },
    };
    queryClient.setQueryData(queryKeys.showsProgressOverview(), initialOverview);
    queryClient.setQueryData(queryKeys.showProgress(1), initialDetail);
    queryClient.setQueryData(queryKeys.showsWatched(), [
      {
        show,
        last_watched_at: '2026-01-01T00:00:00.000Z',
        plays: 0,
        last_updated_at: '2026-01-01T00:00:00.000Z',
        reset_at: null,
        seasons: [],
      },
    ]);

    const promise1 = service.addEpisode(episode1, show);
    const request1 = await vi.waitFor(() => httpMock.expectOne(API.syncHistory));

    const promise2 = service.addEpisode(episode2, show);
    const request2 = await vi.waitFor(() => {
      const matched = httpMock.match(API.syncHistory);
      expect(matched).toHaveLength(1);
      return matched[0];
    });

    request1.flush({ error: 'first failed' }, { status: 500, statusText: 'Server Error' });
    await promise1;
    request2.flush({ added: { episodes: 1 }, not_found: { episodes: [] } });
    await promise2;

    expect(queryClient.getQueryState(queryKeys.showProgress(1))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(queryKeys.showsProgressOverview())?.isInvalidated).toBe(true);
  });

  it('invalidates History (trimmed to page 1) and Stats for Season and Show history mutations', async () => {
    const show = makeShow(1, null);
    const season = { number: 1, ids: { trakt: 1001 } } as never;

    const resetHistoryAndStats = (): void => {
      queryClient.setQueryData<InfiniteData<HistoryPlay[], number>>(queryKeys.history(), {
        pages: [[], []],
        pageParams: [1, 2],
      });
      queryClient.setQueryData(queryKeys.stats(), { total: 1 });
    };

    resetHistoryAndStats();
    const addSeasonPromise = service.addSeason(season, show, { showConfirm: false });
    const addSeasonRequest = await vi.waitFor(() => httpMock.expectOne(API.syncHistory));
    addSeasonRequest.flush({ added: { episodes: 10 }, not_found: { seasons: [], shows: [] } });
    await addSeasonPromise;
    expect(
      queryClient.getQueryData<InfiniteData<HistoryPlay[], number>>(queryKeys.history())?.pages,
    ).toHaveLength(1);
    expect(queryClient.getQueryState(queryKeys.history())?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(queryKeys.stats())?.isInvalidated).toBe(true);

    resetHistoryAndStats();
    const removeSeasonPromise = service.removeSeason(season, show, { showConfirm: false });
    const removeSeasonRequest = await vi.waitFor(() => httpMock.expectOne(API.syncHistoryRemove));
    removeSeasonRequest.flush({ deleted: { episodes: 10 }, not_found: { seasons: [], shows: [] } });
    await removeSeasonPromise;
    expect(
      queryClient.getQueryData<InfiniteData<HistoryPlay[], number>>(queryKeys.history())?.pages,
    ).toHaveLength(1);
    expect(queryClient.getQueryState(queryKeys.stats())?.isInvalidated).toBe(true);

    resetHistoryAndStats();
    const addShowPromise = service.addShow(show, { showConfirm: false });
    const addShowRequest = await vi.waitFor(() => httpMock.expectOne(API.syncHistory));
    addShowRequest.flush({ added: { episodes: 10 }, not_found: { shows: [] } });
    await addShowPromise;
    expect(
      queryClient.getQueryData<InfiniteData<HistoryPlay[], number>>(queryKeys.history())?.pages,
    ).toHaveLength(1);
    expect(queryClient.getQueryState(queryKeys.stats())?.isInvalidated).toBe(true);

    resetHistoryAndStats();
    const removeShowPromise = service.removeShow(show, { showConfirm: false });
    const removeShowRequest = await vi.waitFor(() => httpMock.expectOne(API.syncHistoryRemove));
    removeShowRequest.flush({ deleted: { episodes: 10 }, not_found: { shows: [] } });
    await removeShowPromise;
    expect(
      queryClient.getQueryData<InfiniteData<HistoryPlay[], number>>(queryKeys.history())?.pages,
    ).toHaveLength(1);
    expect(queryClient.getQueryState(queryKeys.stats())?.isInvalidated).toBe(true);

    resetHistoryAndStats();
    const missingSeasonPromise = service.addSeason(season, show, { showConfirm: false });
    const missingSeasonRequest = await vi.waitFor(() => httpMock.expectOne(API.syncHistory));
    missingSeasonRequest.flush({
      added: { episodes: 0 },
      not_found: { seasons: [season], shows: [] },
    });
    await missingSeasonPromise;
    expect(queryClient.getQueryState(queryKeys.stats())?.isInvalidated).toBe(false);
    expect(snackBarMock.open).toHaveBeenCalledWith('Show(s) not found', 'Reload', {
      duration: 6000,
    });
  });

  it('optimistically marks a show as seen and rolls back on HTTP 500', async () => {
    const show = makeShow(1, null);
    const episode2 = makeEpisode(102, 1, 2, 'Ep 2');
    const initialDetail = makeShowProgress(episode2, 1);
    const initialOverview: ShowsProgressOverviewMap = {
      '1': {
        aired: 3,
        completed: 1,
        last_episode: null,
        last_watched_at: '2026-01-01T00:00:00.000Z',
        next_episode: episode2,
        reset_at: null,
      },
    };
    const initialWatchlist = [
      {
        id: 1,
        show,
        listed_at: '2026-01-01T00:00:00.000Z',
        notes: null,
        type: 'show' as const,
      },
    ];
    queryClient.setQueryData(queryKeys.showsProgressOverview(), initialOverview);
    queryClient.setQueryData(queryKeys.showProgress(1), initialDetail);
    queryClient.setQueryData(queryKeys.showsWatched(), []);
    queryClient.setQueryData(queryKeys.watchlist(), initialWatchlist);

    const promise = service.addShow(show, { showConfirm: false });
    const request = await vi.waitFor(() => httpMock.expectOne(API.syncHistory));

    expect(showProgressCache.getCachedShowProgress(1)?.completed).toBe(3);
    expect(showProgressCache.getCachedShowProgress(1)?.next_episode).toBeNull();
    expect(showProgressCache.getShowProgressOverview(1)?.completed).toBe(3);
    expect(showService.showsWatched().map((item) => item.show.ids.trakt)).toEqual([1]);
    expect(listService.watchlist()).toEqual([]);

    request.flush({ error: 'server error' }, { status: 500, statusText: 'Server Error' });
    await promise;

    expect(showProgressCache.getCachedShowProgress(1)).toEqual(initialDetail);
    expect(showProgressCache.getShowProgressOverview(1)).toEqual(initialOverview['1']);
    expect(showService.showsWatched()).toEqual([]);
    expect(listService.watchlist()).toEqual(initialWatchlist);
  });

  it('optimistically removes a show (including favorite) and rolls back on HTTP 500', async () => {
    const show = makeShow(1, null);
    const episode2 = makeEpisode(102, 1, 2, 'Ep 2');
    const initialDetail = makeShowProgress(episode2, 1);
    const initialOverview: ShowsProgressOverviewMap = {
      '1': {
        aired: 3,
        completed: 1,
        last_episode: null,
        last_watched_at: '2026-01-01T00:00:00.000Z',
        next_episode: episode2,
        reset_at: null,
      },
    };
    const initialWatched: ShowWatched[] = [
      {
        show,
        last_watched_at: '2026-01-01T00:00:00.000Z',
        plays: 1,
        last_updated_at: '2026-01-01T00:00:00.000Z',
        reset_at: null,
        seasons: [],
      },
    ];
    queryClient.setQueryData(queryKeys.showsProgressOverview(), initialOverview);
    queryClient.setQueryData(queryKeys.showProgress(1), initialDetail);
    queryClient.setQueryData(queryKeys.showsWatched(), initialWatched);
    showService.addFavorite(show);

    const promise = service.removeShow(show, { showConfirm: false });
    const request = await vi.waitFor(() => httpMock.expectOne(API.syncHistoryRemove));

    expect(showService.showsWatched()).toEqual([]);
    expect(showProgressCache.getCachedShowProgress(1)).toBeUndefined();
    expect(showProgressCache.getShowProgressOverview(1)).toBeUndefined();
    expect(showService.isFavorite(show)).toBe(false);

    request.flush({ error: 'server error' }, { status: 500, statusText: 'Server Error' });
    await promise;

    expect(showService.showsWatched()).toEqual(initialWatched);
    expect(showProgressCache.getCachedShowProgress(1)).toEqual(initialDetail);
    expect(showProgressCache.getShowProgressOverview(1)).toEqual(initialOverview['1']);
    expect(showService.isFavorite(show)).toBe(true);
    showService.removeFavorite(show);
  });

  it('optimistically marks and unmarks a season and rolls back on HTTP 500', async () => {
    const show = makeShow(1, null);
    const episode2 = makeEpisode(102, 1, 2, 'Ep 2');
    const season = { number: 1, ids: { trakt: 1001 } } as never;
    const initialDetail = makeShowProgress(episode2, 1);
    const initialOverview: ShowsProgressOverviewMap = {
      '1': {
        aired: 3,
        completed: 1,
        last_episode: null,
        last_watched_at: '2026-01-01T00:00:00.000Z',
        next_episode: episode2,
        reset_at: null,
      },
    };
    queryClient.setQueryData(queryKeys.showsProgressOverview(), initialOverview);
    queryClient.setQueryData(queryKeys.showProgress(1), initialDetail);

    const addPromise = service.addSeason(season, show, { showConfirm: false });
    const addRequest = await vi.waitFor(() => httpMock.expectOne(API.syncHistory));
    expect(showProgressCache.getCachedShowProgress(1)?.completed).toBe(3);
    expect(showProgressCache.getCachedShowProgress(1)?.seasons?.[0].completed).toBe(3);
    expect(showProgressCache.getShowProgressOverview(1)?.completed).toBe(3);

    addRequest.flush({ error: 'server error' }, { status: 500, statusText: 'Server Error' });
    await addPromise;

    expect(showProgressCache.getCachedShowProgress(1)).toEqual(initialDetail);
    expect(showProgressCache.getShowProgressOverview(1)).toEqual(initialOverview['1']);

    const removePromise = service.removeSeason(season, show, { showConfirm: false });
    const removeRequest = await vi.waitFor(() => httpMock.expectOne(API.syncHistoryRemove));
    expect(showProgressCache.getCachedShowProgress(1)?.completed).toBe(0);
    expect(showProgressCache.getCachedShowProgress(1)?.seasons?.[0].completed).toBe(0);
    expect(showProgressCache.getShowProgressOverview(1)?.completed).toBe(0);

    removeRequest.flush({ error: 'server error' }, { status: 500, statusText: 'Server Error' });
    await removePromise;

    expect(showProgressCache.getCachedShowProgress(1)).toEqual(initialDetail);
    expect(showProgressCache.getShowProgressOverview(1)).toEqual(initialOverview['1']);
  });
});
