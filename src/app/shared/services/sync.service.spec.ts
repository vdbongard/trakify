import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { EMPTY, Observable, of } from 'rxjs';
import { SyncService } from './sync.service';
import { TmdbService } from '../../pages/shows/data/tmdb.service';
import { ConfigService } from './config.service';
import { ShowService } from '../../pages/shows/data/show.service';
import { AuthService } from './auth.service';
import { ListService } from '../../pages/lists/data/list.service';
import { EpisodeService } from '../../pages/shows/data/episode.service';
import { TranslationService } from '../../pages/shows/data/translation.service';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { queryKeys } from '@shared/query-keys';
import { LocalStorage } from '@type/Enum';
import type { LastActivity } from '@type/Trakt';

describe('SyncService', () => {
  let service: SyncService;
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
        s: configSignal,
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
        { provide: ConfigService, useValue: configServiceMock },
        { provide: ListService, useValue: listServiceMock },
        { provide: EpisodeService, useValue: episodeServiceMock },
        { provide: TranslationService, useValue: translationServiceMock },
      ],
    });

    service = TestBed.inject(SyncService);
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  describe('syncEmpty', () => {
    it('should sync stores that are missing from QueryClient', async () => {
      showServiceMock.hasShowsWatchedCache.mockReturnValue(false);
      showServiceMock.hasShowsHiddenCache.mockReturnValue(true);
      listServiceMock.hasCachedWatchlist.mockReturnValue(false);
      listServiceMock.hasCachedLists.mockReturnValue(true);

      const tasks = service.syncEmpty();
      await Promise.all(tasks);

      expect(showServiceMock.syncShowsWatched).toHaveBeenCalled();
      expect(listServiceMock.syncWatchlist).toHaveBeenCalled();
      expect(showServiceMock.syncShowsHidden).not.toHaveBeenCalled();
      expect(listServiceMock.syncLists).not.toHaveBeenCalled();
    });
  });

  describe('resetSubjects', () => {
    it('should reset all tracked signals and query caches', () => {
      showsWatchedSignal.set([{ id: 1 }]);
      showsProgressOverviewSignal.set({ a: { p: 1 } });
      showsHiddenSignal.set([{ id: 2 }]);

      service.resetSubjects();

      expect(showServiceMock.clearCache).toHaveBeenCalledTimes(1);
      expect(showsWatchedSignal()).toEqual([]);
      expect(translationServiceMock.clearCache).toHaveBeenCalledTimes(1);
      expect(showsProgressOverviewSignal()).toEqual({});
      expect(showsHiddenSignal()).toEqual([]);
      expect(episodeServiceMock.clearCache).toHaveBeenCalledTimes(1);
      expect(tmdbServiceMock.clearCache).toHaveBeenCalledTimes(1);
      expect(listServiceMock.clearCache).toHaveBeenCalledTimes(1);
    });
  });

  describe('login state on startup', () => {
    it('resets the stores on a real logout', async () => {
      httpMock.get.mockReturnValue(of(lastActivity('2024-05-01T00:00:00.000Z')));

      TestBed.tick();
      await new Promise((resolve) => setTimeout(resolve, 150));
      const resetSpy = vi.spyOn(service, 'resetSubjects');

      authServiceMock.isLoggedIn.set(false);
      TestBed.tick();

      await vi.waitFor(() => expect(resetSpy).toHaveBeenCalled());
    });

    it('waits for QueryPersistenceService restoration before checking cached watched shows on login', async () => {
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
          {
            provide: ConfigService,
            useValue: {
              config: {
                s: configSignal,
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

      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(deferredShowServiceMock.hasShowsWatchedCache).not.toHaveBeenCalled();
      expect(fetchLastActivitySpy).not.toHaveBeenCalled();

      deferredShowServiceMock.hasShowsWatchedCache.mockReturnValue(true);
      resolveRestored();
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(deferredShowServiceMock.hasShowsWatchedCache).toHaveBeenCalledTimes(1);
      expect(fetchLastActivitySpy).not.toHaveBeenCalled();
    });
  });

  describe('syncShowsTranslations', () => {
    it('should evict stale translations and skip syncing when language is English', async () => {
      configSignal.update((cfg) => ({ ...cfg, language: 'en-US' }));
      vi.spyOn(service.showService, 'shows').mockReturnValue([mockShow(10)]);

      await service.syncShowsTranslations();

      expect(translationServiceMock.evictOutdatedTranslations).toHaveBeenCalledWith('en-US');
      expect(translationServiceMock.ensureShowTranslation).not.toHaveBeenCalled();
    });
  });

  describe('syncEpisode', () => {
    it('should sync episode, tmdb episode and translation when available', async () => {
      vi.spyOn(service.showService, 'shows').mockReturnValue([mockShow(1, 99)]);

      await service.syncEpisode(1, 2, 3, 'de-DE', { force: true, tier: 1 });

      expect(episodeServiceMock.syncEpisode).toHaveBeenCalledWith(1, 2, 3, {
        force: true,
        tier: 1,
      });
      expect(tmdbServiceMock.syncTmdbEpisode).toHaveBeenCalledWith(99, 2, 3, { force: true });
      expect(translationServiceMock.ensureEpisodeTranslation).toHaveBeenCalledWith(1, 2, 3, {
        language: 'de-DE',
        force: true,
      });
    });
  });

  describe('syncShowsNextEpisodes', () => {
    it('should sync only the next episode translations and the watchlist episodes', async () => {
      const show10 = '10';
      configSignal.update((cfg) => ({ ...cfg, language: 'de-DE' }));
      vi.spyOn(service.showService, 'shows').mockReturnValue([mockShow(10, 10), mockShow(20)]);
      showsProgressOverviewSignal.set({
        [show10]: {
          next_episode: { season: 2, number: 4 },
        },
      });
      listServiceMock.watchlist.set([{ show: { ids: { trakt: 20 } } }]);

      const syncEpisodeSpy = vi.spyOn(service, 'syncEpisode').mockResolvedValue(undefined);

      const result = await service.syncShowsNextEpisodes({ deferPublish: true });

      expect(translationServiceMock.evictStaleEpisodeTranslations).toHaveBeenCalledWith(
        10,
        2,
        4,
        'de-DE',
      );
      expect(translationServiceMock.ensureEpisodeTranslation).toHaveBeenCalledWith(10, 2, 4, {
        language: 'de-DE',
        force: undefined,
      });
      expect(syncEpisodeSpy).toHaveBeenCalledWith(20, 1, 1, 'de-DE', {
        deferPublish: true,
        tier: 1,
      });
      expect(syncEpisodeSpy).not.toHaveBeenCalledWith(10, 2, 4, 'de-DE', expect.anything());
      expect(episodeServiceMock.syncEpisode).not.toHaveBeenCalled();
      expect(result).toBe(0);
    });

    it('does not fail the step for a watchlist show that has not aired yet', async () => {
      configSignal.update((cfg) => ({ ...cfg, language: 'de-DE' }));
      listServiceMock.watchlist.set([
        { show: { ...mockShow(20, 20), aired_episodes: 0 } },
        { show: { ...mockShow(21, 21), aired_episodes: 8 } },
      ]);
      vi.spyOn(service, 'syncEpisode').mockResolvedValue(undefined);

      const result = await service.syncShowsNextEpisodes();

      expect(service.syncEpisode).toHaveBeenCalledTimes(1);
      expect(service.syncEpisode).toHaveBeenCalledWith(21, 1, 1, 'de-DE', { tier: 1 });
      expect(result).toBe(0);
    });
  });

  describe('sync', () => {
    it('runs full force sync flow and persists last activity', async () => {
      const activity = lastActivity('2024-05-01T00:00:00.000Z');
      const syncShowsProgressSpy = vi
        .spyOn(service, 'syncShowsProgress')
        .mockResolvedValue(undefined);
      const syncShowsTranslationsSpy = vi
        .spyOn(service, 'syncShowsTranslations')
        .mockResolvedValue(0);
      const syncListItemsSpy = vi.spyOn(service, 'syncListItems').mockResolvedValue(0);
      const syncShowsNextEpisodesSpy = vi
        .spyOn(service, 'syncShowsNextEpisodes')
        .mockResolvedValue(0);
      const removeUnusedSpy = vi.spyOn(service, 'removeUnused').mockResolvedValue(undefined);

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
      const resetSpy = vi.spyOn(service, 'resetSubjects');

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
});
