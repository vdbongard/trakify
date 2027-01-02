import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { signal } from '@angular/core';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { of } from 'rxjs';
import { SyncService } from './sync.service';
import { ConfigService } from '@core/config/config.service';
import { AuthService } from '@core/auth/auth.service';
import { ShowService } from '@core/data/shows/show.service';
import { ShowProgressCacheService } from '@core/data/show-progress/show-progress-cache.service';
import { ListService } from '@core/data/lists/list.service';
import { TranslationService } from '@core/data/translations/translation.service';
import { EpisodeService } from '@core/data/episodes/episode.service';
import { TmdbService } from '@core/data/tmdb/tmdb.service';
import { SeasonService } from '@core/data/episodes/season.service';
import { mockShow } from '@shared/mocks/mockShow';
import { queryKeys } from '@core/query/query-keys';
import { resetRateLimit } from '@core/http/rate-limit';

describe('SyncService force sync', () => {
  let syncService: SyncService;
  let episodeService: EpisodeService;
  let showProgressCache: ShowProgressCacheService;
  let queryClient: QueryClient;

  const freshNext = {
    season: 2,
    number: 4,
    title: 'Fresh next',
    first_aired: '2026-11-01T20:00:00.000Z',
    ids: { trakt: 999, tmdb: 888, imdb: null, tvdb: null, tvrage: null },
  };
  const watchedEntry = {
    last_updated_at: null,
    last_watched_at: '2026-01-01T00:00:00.000Z',
    plays: 5,
    reset_at: null,
    show: mockShow,
  };
  const overviewEntry = {
    show: mockShow,
    progress: {
      aired: 10,
      completed: 9,
      last_episode: null,
      last_watched_at: null,
      next_episode: freshNext,
      reset_at: null,
    },
  };

  beforeEach(() => {
    resetRateLimit();
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    TestBed.configureTestingModule({
      providers: [
        provideTanStackQuery(() => queryClient),
        {
          provide: HttpClient,
          useValue: {
            get: vi.fn((url: string) => {
              if (url.includes('/sync/watched/shows'))
                return url.includes('page=1&') ? of([watchedEntry]) : of([]);
              if (url.includes('/users/hidden/progress_watched')) return of([]);
              if (url.includes('/users/me/watchlist/shows')) return of([]);
              if (url.includes('/users/me/lists')) return of([]);
              if (url.includes('/sync/progress/watched'))
                return url.includes('page=1&') ? of([overviewEntry]) : of([]);
              return of([]);
            }),
          },
        },
        { provide: AuthService, useValue: { isLoggedIn: signal(true) } },
        { provide: MatSnackBar, useValue: { open: vi.fn() } },
        ConfigService,
        ShowService,
        ListService,
        TranslationService,
        EpisodeService,
        TmdbService,
        SeasonService,
        SyncService,
      ],
    });
    syncService = TestBed.inject(SyncService);
    episodeService = TestBed.inject(EpisodeService);
    showProgressCache = TestBed.inject(ShowProgressCacheService);
  });

  it('keeps the freshly synced next episode instead of evicting it as an orphan', async () => {
    await syncService.sync({} as never, { force: true });

    const progress = showProgressCache.getShowProgressOverview(mockShow.ids.trakt);
    expect(progress?.next_episode).toMatchObject({ season: 2, number: 4 });
  });

  it('resolves the next episode from synced progress after a force sync', async () => {
    await syncService.sync({} as never, { force: true });

    const progress = showProgressCache.getShowProgressOverview(mockShow.ids.trakt);
    const nextEpisode = episodeService.toNextEpisode(progress, episodeService.episodes(), mockShow);
    expect(nextEpisode).toBeDefined();
  });

  it('still evicts progress for shows that are no longer synced', async () => {
    const orphanId = 999999;
    queryClient.setQueryData(queryKeys.showsProgressOverview(), {
      [String(orphanId)]: {
        aired: 1,
        completed: 0,
        last_episode: null,
        last_watched_at: null,
        next_episode: null,
        reset_at: null,
      },
    });
    queryClient.setQueryData(queryKeys.showProgress(orphanId), {
      aired: 1,
      completed: 0,
      last_episode: null,
      last_watched_at: null,
      next_episode: null,
      reset_at: null,
      seasons: [],
    });

    await syncService.sync({} as never, { force: true });

    expect(showProgressCache.getShowProgressOverview(orphanId)).toBeUndefined();
    expect(showProgressCache.getCachedShowProgress(orphanId)).toBeUndefined();
    expect(
      showProgressCache.getShowProgressOverview(mockShow.ids.trakt)?.next_episode,
    ).toMatchObject({
      season: 2,
      number: 4,
    });
  });
});
