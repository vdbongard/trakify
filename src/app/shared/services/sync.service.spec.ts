import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { EMPTY, Observable, of } from 'rxjs';
import { SyncService } from './sync.service';
import { SyncStepsService } from './sync-steps.service';
import { TmdbService } from '../../pages/shows/data/tmdb.service';
import { ConfigService } from './config.service';
import { ShowService } from '../../pages/shows/data/show.service';
import { ShowProgressCacheService } from '../../pages/shows/data/show-progress-cache.service';
import { AuthService } from './auth.service';
import { ListService } from '../../pages/lists/data/list.service';
import { EpisodeService } from '../../pages/shows/data/episode.service';
import { TranslationService } from '../../pages/shows/data/translation.service';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { queryKeys } from '@shared/query-keys';
import { LEGACY_SERVER_CACHE_STORAGE_KEYS } from '@constants';
import { LocalStorage } from '@type/Enum';
import type { LastActivity } from '@type/trakt/user';

describe('SyncService', () => {
  let service: SyncService;
  let stepsService: SyncStepsService;
  let queryClient: QueryClient;

  let httpMock: {
    get: ReturnType<typeof vi.fn>;
  };
  let snackBarMock: {
    open: ReturnType<typeof vi.fn>;
  };
  let authServiceMock: {
    isLoggedIn: WritableSignal<boolean>;
  };
  let queryPersistenceMock: {
    whenRestored: ReturnType<typeof vi.fn>;
    clearCache: ReturnType<typeof vi.fn>;
  };

  let showsWatchedSignal: WritableSignal<unknown[]>;
  let showsHiddenSignal: WritableSignal<unknown[]>;
  let showsProgressOverviewSignal: WritableSignal<Record<string, unknown>>;
  let showServiceMock: {
    showsWatched: WritableSignal<unknown[]>;
    showsHidden: WritableSignal<unknown[]>;
    showsProgressOverview: WritableSignal<Record<string, unknown>>;
    hasShowsWatchedCache: ReturnType<typeof vi.fn>;
    hasShowsHiddenCache: ReturnType<typeof vi.fn>;
    syncShowsWatched: ReturnType<typeof vi.fn>;
    syncShowsHidden: ReturnType<typeof vi.fn>;
    syncShowsProgress: ReturnType<typeof vi.fn>;
    clearCache: ReturnType<typeof vi.fn>;
    removeOrphanedProgress: ReturnType<typeof vi.fn>;
    shows: ReturnType<typeof vi.fn>;
  };
  let tmdbServiceMock: {
    clearCache: ReturnType<typeof vi.fn>;
    syncTmdbEpisode: ReturnType<typeof vi.fn>;
  };
  let listServiceMock: {
    watchlist: WritableSignal<unknown[]>;
    lists: WritableSignal<unknown[]>;
    syncWatchlist: ReturnType<typeof vi.fn>;
    syncLists: ReturnType<typeof vi.fn>;
    syncListItems: ReturnType<typeof vi.fn>;
    hasCachedWatchlist: ReturnType<typeof vi.fn>;
    hasCachedLists: ReturnType<typeof vi.fn>;
    clearCache: ReturnType<typeof vi.fn>;
  };
  let translationServiceMock: {
    ensureShowTranslation: ReturnType<typeof vi.fn>;
    ensureEpisodeTranslation: ReturnType<typeof vi.fn>;
    evictStaleEpisodeTranslations: ReturnType<typeof vi.fn>;
    removeOrphanedTranslations: ReturnType<typeof vi.fn>;
    evictOutdatedTranslations: ReturnType<typeof vi.fn>;
    clearCache: ReturnType<typeof vi.fn>;
  };
  let episodeServiceMock: {
    syncEpisode: ReturnType<typeof vi.fn>;
    removeOrphanedEpisodes: ReturnType<typeof vi.fn>;
    clearCache: ReturnType<typeof vi.fn>;
    addMissingShowProgress: ReturnType<typeof vi.fn>;
  };

  let configSignal: WritableSignal<{
    language: string;
    lastFetchedAt: {
      sync: string;
      progress?: string;
      episodes?: string;
      showProgress: Record<string, string>;
    };
  }>;
  let configSyncMock: ReturnType<typeof vi.fn>;

  function mockShow(
    traktId: number,
    tmdbId?: number,
  ): {
    ids: { trakt: number; slug: string; tmdb?: number };
    title: string;
    year: number;
  } {
    return {
      ids: {
        trakt: traktId,
        slug: `show-${traktId}`,
        ...(tmdbId ? { tmdb: tmdbId } : {}),
      },
      title: `Show ${traktId}`,
      year: 2024,
    };
  }

  function lastActivity(date: string): LastActivity {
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
        watched_at: date,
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
        hidden_at: date,
      },
      comments: {
        liked_at: date,
        blocked_at: date,
      },
      lists: {
        liked_at: date,
        updated_at: date,
        commented_at: date,
      },
      watchlist: {
        updated_at: date,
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

  beforeEach(() => {
    localStorage.clear();
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    httpMock = {
      get: vi.fn(),
    };

    snackBarMock = {
      open: vi.fn(() => ({
        onAction: (): Observable<unknown> => EMPTY,
      })),
    };

    authServiceMock = {
      isLoggedIn: signal(true),
    };

    queryPersistenceMock = {
      whenRestored: vi.fn(() => Promise.resolve()),
      clearCache: vi.fn(() => Promise.resolve()),
    };

    showsWatchedSignal = signal<unknown[]>([]);
    showsHiddenSignal = signal<unknown[]>([]);
    showsProgressOverviewSignal = signal<Record<string, unknown>>({});
    listServiceMock = {
      watchlist: signal<unknown[]>([]),
      lists: signal<unknown[]>([]),
      syncWatchlist: vi.fn(() => Promise.resolve([])),
      syncLists: vi.fn(() => Promise.resolve([])),
      syncListItems: vi.fn(() => Promise.resolve([])),
      hasCachedWatchlist: vi.fn(() => true),
      hasCachedLists: vi.fn(() => true),
      clearCache: vi.fn(),
    };

    configSignal = signal({
      language: 'en-US',
      lastFetchedAt: {
        sync: new Date().toISOString(),
        showProgress: {},
      },
    });
    configSyncMock = vi.fn(() => Promise.resolve());

    tmdbServiceMock = {
      clearCache: vi.fn(),
      syncTmdbEpisode: vi.fn(() => Promise.resolve()),
    };

    showServiceMock = {
      showsWatched: showsWatchedSignal,
      showsHidden: showsHiddenSignal,
      showsProgressOverview: showsProgressOverviewSignal,
      hasShowsWatchedCache: vi.fn(() => true),
      hasShowsHiddenCache: vi.fn(() => true),
      syncShowsWatched: vi.fn(() => Promise.resolve([])),
      syncShowsHidden: vi.fn(() => Promise.resolve([])),
      syncShowsProgress: vi.fn(() => Promise.resolve({})),
      clearCache: vi.fn(() => {
        showsWatchedSignal.set([]);
        showsHiddenSignal.set([]);
        showsProgressOverviewSignal.set({});
      }),
      removeOrphanedProgress: vi.fn(),
      shows: vi.fn(() => []),
    };

    const configServiceMock = {
      config: {
        signal: configSignal,
        sync: configSyncMock,
      },
    };

    episodeServiceMock = {
      syncEpisode: vi.fn(() => Promise.resolve()),
      removeOrphanedEpisodes: vi.fn(),
      clearCache: vi.fn(),
      addMissingShowProgress: vi.fn(),
    };

    translationServiceMock = {
      ensureShowTranslation: vi.fn(() => Promise.resolve(undefined)),
      ensureEpisodeTranslation: vi.fn(() => Promise.resolve(undefined)),
      evictStaleEpisodeTranslations: vi.fn(),
      removeOrphanedTranslations: vi.fn(),
      evictOutdatedTranslations: vi.fn(),
      clearCache: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        provideTanStackQuery(() => queryClient),
        { provide: HttpClient, useValue: httpMock },
        { provide: MatSnackBar, useValue: snackBarMock },
        { provide: AuthService, useValue: authServiceMock },
        { provide: QueryPersistenceService, useValue: queryPersistenceMock },
        { provide: TmdbService, useValue: tmdbServiceMock },
        { provide: ShowService, useValue: showServiceMock },
        { provide: ShowProgressCacheService, useValue: showServiceMock },
        { provide: ConfigService, useValue: configServiceMock },
        { provide: ListService, useValue: listServiceMock },
        { provide: EpisodeService, useValue: episodeServiceMock },
        { provide: TranslationService, useValue: translationServiceMock },
      ],
    });

    service = TestBed.inject(SyncService);
    stepsService = TestBed.inject(SyncStepsService);
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('fetchLastActivity', () => {
    it('should request last activity endpoint', async () => {
      const fetched = lastActivity('2024-01-01T00:00:00.000Z');
      httpMock.get.mockReturnValue(of(fetched));

      const result = await service.fetchLastActivity();

      expect(httpMock.get).toHaveBeenCalledTimes(1);
      expect(result).toEqual(fetched);
    });
  });

  describe('login state on startup', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('keeps stores hydrated from storage while the access token is being refreshed', async () => {
      vi.useFakeTimers();
      const cached = [mockShow(10)];
      showsWatchedSignal.set(cached);
      const resetSpy = vi.spyOn(stepsService, 'resetSubjects');

      authServiceMock.isLoggedIn.set(false);
      TestBed.tick();

      await vi.advanceTimersByTimeAsync(150);

      expect(resetSpy).not.toHaveBeenCalled();
      expect(showsWatchedSignal()).toEqual(cached);
    });

    it('resets the stores on a real logout', async () => {
      vi.useFakeTimers();
      httpMock.get.mockReturnValue(of(lastActivity('2024-05-01T00:00:00.000Z')));

      TestBed.tick();
      await vi.advanceTimersByTimeAsync(150);
      const resetSpy = vi.spyOn(stepsService, 'resetSubjects');

      authServiceMock.isLoggedIn.set(false);
      TestBed.tick();

      await vi.advanceTimersByTimeAsync(150);
      expect(resetSpy).toHaveBeenCalled();
    });

    it('waits for QueryPersistenceService restoration before checking cached watched shows on login', async () => {
      vi.useFakeTimers();
      let resolveRestored!: () => void;
      const restoredPromise = new Promise<void>((resolve) => {
        resolveRestored = resolve;
      });
      const deferredShowServiceMock = {
        ...showServiceMock,
        hasShowsWatchedCache: vi.fn(() => false),
      };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideTanStackQuery(
            () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
          ),
          { provide: HttpClient, useValue: httpMock },
          { provide: MatSnackBar, useValue: snackBarMock },
          { provide: AuthService, useValue: { isLoggedIn: signal(true) } },
          {
            provide: QueryPersistenceService,
            useValue: { whenRestored: (): Promise<void> => restoredPromise },
          },
          { provide: TmdbService, useValue: tmdbServiceMock },
          { provide: ShowService, useValue: deferredShowServiceMock },
          { provide: ShowProgressCacheService, useValue: deferredShowServiceMock },
          {
            provide: ConfigService,
            useValue: {
              config: {
                signal: configSignal,
                sync: configSyncMock,
              },
            },
          },
          { provide: ListService, useValue: listServiceMock },
          { provide: EpisodeService, useValue: episodeServiceMock },
          { provide: TranslationService, useValue: translationServiceMock },
        ],
      });

      const deferredSyncService = TestBed.inject(SyncService);
      const fetchLastActivitySpy = vi.spyOn(deferredSyncService, 'fetchLastActivity');

      await vi.advanceTimersByTimeAsync(150);
      expect(deferredShowServiceMock.hasShowsWatchedCache).not.toHaveBeenCalled();
      expect(fetchLastActivitySpy).not.toHaveBeenCalled();

      deferredShowServiceMock.hasShowsWatchedCache.mockReturnValue(true);
      resolveRestored();
      await vi.advanceTimersByTimeAsync(20);

      expect(deferredShowServiceMock.hasShowsWatchedCache).toHaveBeenCalledTimes(1);
      expect(fetchLastActivitySpy).not.toHaveBeenCalled();
    });
  });

  describe('sync', () => {
    it('returns early when user is logged out', async () => {
      authServiceMock.isLoggedIn.set(false);

      await service.sync(lastActivity('2024-04-01T00:00:00.000Z'));

      expect(service.isSyncing()).toBe(false);
      expect(showServiceMock.syncShowsWatched).not.toHaveBeenCalled();
    });

    it('runs full force sync flow and persists last activity', async () => {
      const activity = lastActivity('2024-05-01T00:00:00.000Z');
      const syncShowsProgressSpy = vi
        .spyOn(stepsService, 'syncShowsProgress')
        .mockResolvedValue(undefined);
      const syncShowsTranslationsSpy = vi
        .spyOn(stepsService, 'syncShowsTranslations')
        .mockResolvedValue(0);
      const syncListItemsSpy = vi.spyOn(stepsService, 'syncListItems').mockResolvedValue(0);
      const syncShowsNextEpisodesSpy = vi
        .spyOn(stepsService, 'syncShowsNextEpisodes')
        .mockResolvedValue(0);
      const removeUnusedSpy = vi.spyOn(stepsService, 'removeUnused').mockResolvedValue(undefined);

      await service.sync(activity, { force: true, showSyncingSnackbar: true });

      expect(showServiceMock.syncShowsWatched).toHaveBeenCalled();
      expect(showServiceMock.syncShowsHidden).toHaveBeenCalled();
      expect(listServiceMock.syncWatchlist).toHaveBeenCalled();
      expect(listServiceMock.syncLists).toHaveBeenCalled();
      expect(configSyncMock).toHaveBeenCalled();
      expect(syncShowsProgressSpy).toHaveBeenCalled();
      expect(syncShowsTranslationsSpy).toHaveBeenCalled();
      expect(syncListItemsSpy).toHaveBeenCalled();
      expect(syncShowsNextEpisodesSpy).toHaveBeenCalled();
      expect(removeUnusedSpy).toHaveBeenCalled();
      expect(queryClient.getQueryData(queryKeys.lastActivity())).toEqual(activity);
      expect(snackBarMock.open.mock.calls.map(([message]) => message)).toEqual([
        'Sync started',
        'Sync complete',
      ]);
      expect(service.isSyncing()).toBe(false);
    });

    it('summarizes a partial failure and keeps syncing the remaining data', async () => {
      const activity = lastActivity('2024-05-01T00:00:00.000Z');
      showServiceMock.syncShowsWatched.mockRejectedValueOnce(new Error('sync failed'));

      await service.sync(activity, { force: true, showSyncingSnackbar: true });

      expect(showServiceMock.syncShowsHidden).toHaveBeenCalled();
      expect(configSyncMock).not.toHaveBeenCalledWith({ force: true });
      expect(queryClient.getQueryData(queryKeys.lastActivity())).toBeUndefined();
      expect(snackBarMock.open).toHaveBeenCalledWith(
        'Synced, 1 failed - will retry next sync',
        undefined,
        { duration: 2000 },
      );
      expect(snackBarMock.open.mock.calls.map(([message]) => message)).toEqual([
        'Sync started',
        'Synced, 1 failed - will retry next sync',
      ]);
      expect(snackBarMock.open).not.toHaveBeenCalledWith('sync failed', 'Reload', {
        duration: 6000,
      });
      expect(service.isSyncing()).toBe(false);
    });

    it('records the sync timestamp when only isolated items failed, but withholds the last activity', async () => {
      const activity = lastActivity('2024-05-01T00:00:00.000Z');
      configSignal.update((cfg) => ({ ...cfg, language: 'de-DE' }));
      vi.spyOn(service.showService, 'shows').mockReturnValue([mockShow(10), mockShow(11)]);
      translationServiceMock.ensureShowTranslation
        .mockRejectedValueOnce(new Error('translation failed'))
        .mockResolvedValueOnce(undefined);

      await service.sync(activity, { force: true, showSyncingSnackbar: true });

      expect(snackBarMock.open).toHaveBeenCalledWith(
        'Synced, 1 failed - will retry next sync',
        undefined,
        { duration: 2000 },
      );
      expect(configSyncMock).toHaveBeenCalled();
      expect(configSignal().lastFetchedAt.sync).not.toBe(new Date(0).toISOString());
      expect(queryClient.getQueryData(queryKeys.lastActivity())).toBeUndefined();
    });

    it('records nothing when a top-level batch fails', async () => {
      const activity = lastActivity('2024-05-01T00:00:00.000Z');
      showServiceMock.syncShowsWatched.mockRejectedValueOnce(new Error('sync failed'));

      await service.sync(activity, { force: true, showSyncingSnackbar: true });

      expect(queryClient.getQueryData(queryKeys.lastActivity())).toBeUndefined();
      expect(configSyncMock).not.toHaveBeenCalledWith({ force: true });
    });

    it('summarizes a failure from a later sync batch', async () => {
      const activity = lastActivity('2024-05-01T00:00:00.000Z');
      vi.spyOn(stepsService, 'syncListItems').mockRejectedValue(new Error('list items failed'));

      await service.sync(activity, { force: true, showSyncingSnackbar: true });

      expect(snackBarMock.open).toHaveBeenCalledWith(
        'Synced, 1 failed - will retry next sync',
        undefined,
        { duration: 2000 },
      );
      expect(service.isSyncing()).toBe(false);
    });

    it('does not queue duplicate watchlist or lists syncs when remote activity is newer and cache is empty', async () => {
      const previousActivity = lastActivity('2024-04-01T00:00:00.000Z');
      const newerActivity = lastActivity('2024-05-01T00:00:00.000Z');
      queryClient.setQueryData(queryKeys.lastActivity(), previousActivity);
      listServiceMock.hasCachedWatchlist.mockReturnValue(false);
      listServiceMock.hasCachedLists.mockReturnValue(false);

      await service.sync(newerActivity);

      expect(listServiceMock.syncWatchlist).toHaveBeenCalledTimes(1);
      expect(listServiceMock.syncLists).toHaveBeenCalledTimes(1);
    });
  });

  describe('syncNew', () => {
    it('should fetch last activity and trigger sync', async () => {
      const activity = lastActivity('2024-02-01T00:00:00.000Z');
      vi.spyOn(service, 'fetchLastActivity').mockResolvedValue(activity);
      const syncSpy = vi.spyOn(service, 'sync').mockResolvedValue();

      await service.syncNew({ force: true });

      expect(syncSpy).toHaveBeenCalledWith(activity, { force: true });
    });
  });

  describe('syncAll', () => {
    it('clears QueryClient and IndexedDB snapshot while keeping config and favorites', async () => {
      localStorage.setItem(LocalStorage.CONFIG, JSON.stringify({ language: 'en-US' }));
      localStorage.setItem(LocalStorage.FAVORITES, JSON.stringify([1, 2]));
      const activity = lastActivity('2024-03-01T00:00:00.000Z');
      vi.spyOn(service, 'fetchLastActivity').mockResolvedValue(activity);
      const syncSpy = vi.spyOn(service, 'sync').mockResolvedValue();
      const resetSpy = vi.spyOn(stepsService, 'resetSubjects');

      await service.syncAll({ showSyncingSnackbar: true });

      expect(queryPersistenceMock.clearCache).toHaveBeenCalledTimes(1);
      expect(resetSpy).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem(LocalStorage.CONFIG)).toBe(JSON.stringify({ language: 'en-US' }));
      expect(localStorage.getItem(LocalStorage.FAVORITES)).toBe(JSON.stringify([1, 2]));
      expect(syncSpy).toHaveBeenCalledWith(activity, {
        showSyncingSnackbar: true,
        force: true,
      });
    });
  });

  describe('legacy localStorage cleanup', () => {
    it('deletes all legacy server-cache keys on startup while preserving OAuth tokens, config, and favorites', () => {
      TestBed.resetTestingModule();
      for (const key of LEGACY_SERVER_CACHE_STORAGE_KEYS) {
        localStorage.setItem(key, JSON.stringify({ legacy: key }));
      }
      localStorage.setItem('access_token', 'oauth-token');
      localStorage.setItem(LocalStorage.CONFIG, JSON.stringify({ language: 'de-DE' }));
      localStorage.setItem(LocalStorage.FAVORITES, JSON.stringify([9]));

      TestBed.configureTestingModule({
        providers: [
          provideTanStackQuery(
            () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
          ),
          { provide: HttpClient, useValue: httpMock },
          { provide: MatSnackBar, useValue: snackBarMock },
          { provide: AuthService, useValue: { isLoggedIn: signal(false) } },
          { provide: QueryPersistenceService, useValue: queryPersistenceMock },
          { provide: TmdbService, useValue: tmdbServiceMock },
          { provide: ShowService, useValue: showServiceMock },
          { provide: ShowProgressCacheService, useValue: showServiceMock },
          {
            provide: ConfigService,
            useValue: { config: { signal: configSignal, sync: configSyncMock } },
          },
          { provide: ListService, useValue: listServiceMock },
          { provide: EpisodeService, useValue: episodeServiceMock },
          { provide: TranslationService, useValue: translationServiceMock },
        ],
      });

      TestBed.inject(SyncService);

      for (const key of LEGACY_SERVER_CACHE_STORAGE_KEYS) {
        expect(localStorage.getItem(key)).toBeNull();
      }
      expect(localStorage.getItem('access_token')).toBe('oauth-token');
      expect(localStorage.getItem(LocalStorage.CONFIG)).toBe(JSON.stringify({ language: 'de-DE' }));
      expect(localStorage.getItem(LocalStorage.FAVORITES)).toBe(JSON.stringify([9]));
    });
  });

  describe('pending sync targets', () => {
    function setupPendingSyncService(options: {
      isLoggedIn: WritableSignal<boolean>;
      isRefreshing?: WritableSignal<boolean>;
      showServiceOverrides?: Partial<typeof showServiceMock>;
    }): SyncService {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideTanStackQuery(
            () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
          ),
          { provide: HttpClient, useValue: httpMock },
          { provide: MatSnackBar, useValue: snackBarMock },
          {
            provide: AuthService,
            useValue: {
              isLoggedIn: options.isLoggedIn,
              ...(options.isRefreshing ? { isRefreshing: options.isRefreshing } : {}),
            },
          },
          { provide: QueryPersistenceService, useValue: queryPersistenceMock },
          { provide: TmdbService, useValue: tmdbServiceMock },
          {
            provide: ShowService,
            useValue: { ...showServiceMock, ...options.showServiceOverrides },
          },
          {
            provide: ShowProgressCacheService,
            useValue: { ...showServiceMock, ...options.showServiceOverrides },
          },
          {
            provide: ConfigService,
            useValue: {
              config: {
                signal: signal({
                  language: 'en-US',
                  lastFetchedAt: { sync: null, showProgress: {} },
                }),
                sync: configSyncMock,
              },
            },
          },
          { provide: ListService, useValue: listServiceMock },
          { provide: EpisodeService, useValue: episodeServiceMock },
          { provide: TranslationService, useValue: translationServiceMock },
        ],
      });
      return TestBed.inject(SyncService);
    }

    afterEach(() => {
      vi.useRealTimers();
    });

    it('reports targets as pending from login through each sync phase until settled', async () => {
      vi.useFakeTimers();
      let resolveLastActivity!: (value: LastActivity) => void;
      let resolveBulk!: () => void;
      let resolveProgress!: () => void;
      let resolveNextEpisodes!: () => void;

      const hasWatchedCache = signal(false);
      const isLoggedIn = signal(false);
      const loginSyncService = setupPendingSyncService({
        isLoggedIn,
        showServiceOverrides: {
          hasShowsWatchedCache: vi.fn(() => hasWatchedCache()),
          syncShowsWatched: vi.fn(
            () =>
              new Promise<unknown[]>((resolve) => {
                resolveBulk = (): void => {
                  hasWatchedCache.set(true);
                  resolve([]);
                };
              }),
          ),
          syncShowsProgress: vi.fn(
            () =>
              new Promise<Record<string, unknown>>((resolve) => {
                resolveProgress = (): void => resolve({});
              }),
          ),
        },
      });
      vi.spyOn(loginSyncService, 'fetchLastActivity').mockImplementation(
        () =>
          new Promise<LastActivity>((resolve) => {
            resolveLastActivity = resolve;
          }),
      );
      vi.spyOn(TestBed.inject(SyncStepsService), 'syncShowsNextEpisodes').mockImplementation(
        () =>
          new Promise<number>((resolve) => {
            resolveNextEpisodes = (): void => resolve(0);
          }),
      );

      expect(loginSyncService.isSyncingTarget('progress')).toBe(false);

      isLoggedIn.set(true);
      TestBed.tick();

      // Even before delay(100) fires, targets are pending because login sync is scheduled.
      expect(loginSyncService.isSyncingTarget('progress')).toBe(true);
      expect(loginSyncService.isSyncingTarget('watchlist')).toBe(true);
      expect(loginSyncService.isSyncingTarget('lists')).toBe(true);
      expect(loginSyncService.isSyncingTarget('listItems')).toBe(true);

      await vi.advanceTimersByTimeAsync(120);

      // While fetchLastActivity is in-flight, isSyncing and all targets remain active.
      expect(loginSyncService.isSyncing()).toBe(true);
      expect(loginSyncService.isSyncingTarget('progress')).toBe(true);
      expect(loginSyncService.isSyncingTarget('watchlist')).toBe(true);

      resolveLastActivity(lastActivity('2026-05-01T10:00:00.000Z'));
      await vi.advanceTimersByTimeAsync(0);

      // During Step 1/5 (bulk), all targets remain active.
      expect(loginSyncService.isSyncingTarget('progress')).toBe(true);
      expect(loginSyncService.isSyncingTarget('watchlist')).toBe(true);
      expect(loginSyncService.isSyncingTarget('lists')).toBe(true);
      expect(loginSyncService.isSyncingTarget('listItems')).toBe(true);

      resolveBulk();
      await vi.advanceTimersByTimeAsync(0);

      // After Step 1/5, watchlist and lists are settled; progress and listItems wait for Step 2/5.
      expect(loginSyncService.isSyncingTarget('watchlist')).toBe(false);
      expect(loginSyncService.isSyncingTarget('lists')).toBe(false);
      expect(loginSyncService.isSyncingTarget('progress')).toBe(true);
      expect(loginSyncService.isSyncingTarget('listItems')).toBe(true);

      resolveProgress();
      await vi.advanceTimersByTimeAsync(0);

      // After Step 2/5, all list targets are settled even while Step 3/5 is still running.
      expect(loginSyncService.isSyncing()).toBe(true);
      expect(loginSyncService.isSyncingTarget('progress')).toBe(false);
      expect(loginSyncService.isSyncingTarget('listItems')).toBe(false);

      resolveNextEpisodes();
      await vi.advanceTimersByTimeAsync(0);

      expect(loginSyncService.isSyncing()).toBe(false);
    });

    it('reports targets as pending during cold-start token refresh when cache is empty', () => {
      const isLoggedIn = signal(false);
      const isRefreshing = signal(true);
      const refreshingSyncService = setupPendingSyncService({
        isLoggedIn,
        isRefreshing,
        showServiceOverrides: {
          hasShowsWatchedCache: vi.fn(() => false),
        },
      });

      expect(refreshingSyncService.isSyncingTarget('progress')).toBe(true);

      isRefreshing.set(false);
      expect(refreshingSyncService.isSyncingTarget('progress')).toBe(false);
    });

    it('reports no pending targets when cache is already hydrated and sync is fresh', () => {
      expect(service.isSyncingTarget('progress')).toBe(false);
      expect(service.isSyncingTarget('watchlist')).toBe(false);
      expect(service.isSyncingTarget('lists')).toBe(false);
      expect(service.isSyncingTarget('listItems')).toBe(false);
    });

    it('only marks targets that will update during an incremental sync', async () => {
      const previous = lastActivity('2026-05-01T10:00:00.000Z');
      const next = {
        ...previous,
        episodes: {
          ...previous.episodes,
          watched_at: '2026-05-01T11:00:00.000Z',
        },
      };
      queryClient.setQueryData(queryKeys.lastActivity(), previous);

      let resolveWatched!: () => void;
      showServiceMock.syncShowsWatched.mockImplementationOnce(
        () =>
          new Promise<unknown[]>((resolve) => {
            resolveWatched = (): void => resolve([]);
          }),
      );

      const syncPromise = service.sync(next);

      expect(service.isSyncingTarget('progress')).toBe(true);
      expect(service.isSyncingTarget('watchlist')).toBe(false);
      expect(service.isSyncingTarget('lists')).toBe(false);
      expect(service.isSyncingTarget('listItems')).toBe(false);

      resolveWatched();
      await syncPromise;

      expect(service.isSyncingTarget('progress')).toBe(false);
    });

    it('does not mark progress as syncing during an incremental watchlist-only sync when watched shows are cached empty', async () => {
      const previous = lastActivity('2026-05-01T10:00:00.000Z');
      const next = {
        ...previous,
        watchlist: {
          updated_at: '2026-05-01T11:00:00.000Z',
        },
      };
      queryClient.setQueryData(queryKeys.lastActivity(), previous);

      let resolveWatchlist!: () => void;
      listServiceMock.syncWatchlist.mockImplementationOnce(
        () =>
          new Promise<unknown[]>((resolve) => {
            resolveWatchlist = (): void => resolve([]);
          }),
      );

      const syncPromise = service.sync(next);

      expect(service.isSyncingTarget('watchlist')).toBe(true);
      expect(service.isSyncingTarget('progress')).toBe(false);
      expect(service.isSyncingTarget('lists')).toBe(false);
      expect(service.isSyncingTarget('listItems')).toBe(false);

      resolveWatchlist();
      await syncPromise;
    });

    it('resolves syncNew once fetchLastActivity completes without waiting for sync to finish', async () => {
      let resolveSync!: () => void;
      const activity = lastActivity('2026-05-01T10:00:00.000Z');
      vi.spyOn(service, 'fetchLastActivity').mockResolvedValue(activity);
      vi.spyOn(service, 'sync').mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            resolveSync = resolve;
          }),
      );

      await service.syncNew();

      expect(service.isSyncing()).toBe(true);
      resolveSync();
    });

    it('clears pending targets and isSyncing when login fetchLastActivity fails', async () => {
      vi.useFakeTimers();
      const loginSyncService = setupPendingSyncService({
        isLoggedIn: signal(true),
        showServiceOverrides: {
          hasShowsWatchedCache: vi.fn(() => false),
        },
      });
      vi.spyOn(loginSyncService, 'fetchLastActivity').mockRejectedValue(
        new Error('network offline'),
      );

      expect(loginSyncService.isSyncingTarget('progress')).toBe(true);

      await vi.advanceTimersByTimeAsync(150);

      expect(loginSyncService.isSyncing()).toBe(false);
      expect(loginSyncService.isSyncingTarget('progress')).toBe(false);
      expect(loginSyncService.isSyncingTarget('watchlist')).toBe(false);
      expect(loginSyncService.isSyncingTarget('lists')).toBe(false);
      expect(loginSyncService.isSyncingTarget('listItems')).toBe(false);
    });
  });
});
