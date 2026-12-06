import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { EMPTY, Observable, of } from 'rxjs';
import { SyncService, SYNC_STORE_KEY, SYNC_STORE_VERSION } from './sync.service';
import { TmdbService } from '../../pages/shows/data/tmdb.service';
import { ConfigService } from './config.service';
import { ShowService } from '../../pages/shows/data/show.service';
import { AuthService } from './auth.service';
import { ListService } from '../../pages/lists/data/list.service';
import { EpisodeService } from '../../pages/shows/data/episode.service';
import { TranslationService } from '../../pages/shows/data/translation.service';
import { LocalStorageService } from '@services/local-storage.service';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { LocalStorage } from '@type/Enum';
import type { LastActivity } from '@type/Trakt';

interface Syncable<TSignal, TArgs extends unknown[] = [options?: unknown]> {
  s: WritableSignal<TSignal>;
  sync: (...args: TArgs) => Promise<void>;
  syncIds: (ids: readonly (string | number)[], options?: unknown) => Promise<void>;
  evictWhere: (predicate: (key: string) => boolean) => void;
  flush: () => void;
}

describe('SyncService', () => {
  let service: SyncService;

  let httpMock: {
    get: ReturnType<typeof vi.fn>;
  };
  let snackBarMock: {
    open: ReturnType<typeof vi.fn>;
  };
  let authServiceMock: {
    isLoggedIn: WritableSignal<boolean>;
  };
  let localStorageServiceMock: {
    getObject: ReturnType<typeof vi.fn>;
    setObject: ReturnType<typeof vi.fn>;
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
    favorites: Syncable<unknown[]>;
    shows: ReturnType<typeof vi.fn>;
  };
  let favoritesSyncable: Syncable<unknown[]>;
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
  let configFlushMock: ReturnType<typeof vi.fn>;

  function createSyncable<TSignal, TArgs extends unknown[] = [options?: unknown]>(
    initial: TSignal,
  ): Syncable<TSignal, TArgs> {
    return {
      s: signal(initial) as WritableSignal<TSignal>,
      sync: vi.fn(() => Promise.resolve()) as unknown as (...args: TArgs) => Promise<void>,
      syncIds: vi.fn(() => Promise.resolve()) as unknown as (
        ids: readonly (string | number)[],
        options?: unknown,
      ) => Promise<void>,
      evictWhere: vi.fn(() => undefined),
      flush: vi.fn(() => undefined),
    };
  }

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

    localStorageServiceMock = {
      getObject: vi.fn((key: unknown) => (key === SYNC_STORE_KEY ? SYNC_STORE_VERSION : undefined)),
      setObject: vi.fn(),
    };

    showsWatchedSignal = signal<unknown[]>([]);
    showsHiddenSignal = signal<unknown[]>([]);
    showsProgressOverviewSignal = signal<Record<string, unknown>>({});
    favoritesSyncable = createSyncable<unknown[]>([]);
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
    configFlushMock = vi.fn(() => undefined);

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
      favorites: favoritesSyncable,
      shows: vi.fn(() => []),
    };

    const configServiceMock = {
      config: {
        s: configSignal,
        sync: configSyncMock,
        flush: configFlushMock,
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
        { provide: HttpClient, useValue: httpMock },
        { provide: MatSnackBar, useValue: snackBarMock },
        { provide: AuthService, useValue: authServiceMock },
        { provide: LocalStorageService, useValue: localStorageServiceMock },
        { provide: TmdbService, useValue: tmdbServiceMock },
        { provide: ShowService, useValue: showServiceMock },
        { provide: ConfigService, useValue: configServiceMock },
        { provide: ListService, useValue: listServiceMock },
        { provide: EpisodeService, useValue: episodeServiceMock },
        { provide: TranslationService, useValue: translationServiceMock },
      ],
    });

    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {});

    service = TestBed.inject(SyncService);
  });

  afterEach(() => {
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

  describe('syncShowTranslation', () => {
    it('should sync translation for non-English language', async () => {
      await service.syncShowTranslation(42, 'de-DE');

      expect(translationServiceMock.ensureShowTranslation).toHaveBeenCalledWith(42, {
        language: 'de-DE',
        force: undefined,
      });
    });

    it('should skip translation for English language', async () => {
      await service.syncShowTranslation(42, 'en-US');

      expect(translationServiceMock.ensureShowTranslation).not.toHaveBeenCalled();
    });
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
    it('keeps stores hydrated from storage while the access token is being refreshed', async () => {
      const cached = [mockShow(10)];
      showsWatchedSignal.set(cached);
      const resetSpy = vi.spyOn(service, 'resetSubjects');

      authServiceMock.isLoggedIn.set(false);
      TestBed.tick();

      await new Promise((resolve) => setTimeout(resolve, 150));

      expect(resetSpy).not.toHaveBeenCalled();
      expect(showsWatchedSignal()).toEqual(cached);
    });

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
          { provide: HttpClient, useValue: httpMock },
          { provide: MatSnackBar, useValue: snackBarMock },
          { provide: AuthService, useValue: { isLoggedIn: signal(true) } },
          { provide: LocalStorageService, useValue: localStorageServiceMock },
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
                flush: configFlushMock,
              },
            },
          },
          {
            provide: ListService,
            useValue: {
              watchlist: watchlistSyncable,
              lists: listsSyncable,
              listItems: listItemsSyncable,
            },
          },
          {
            provide: EpisodeService,
            useValue: { showsEpisodes: showsEpisodesSyncable, addMissingShowProgress: vi.fn() },
          },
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

  describe('syncListItems', () => {
    it('should sync list items keyed by the numeric trakt list id', async () => {
      listServiceMock.lists.set([
        { ids: { slug: 'list-a', trakt: 11 } },
        { ids: { slug: 'list-b', trakt: 22 } },
      ]);

      await service.syncListItems({ force: true });

      expect(listServiceMock.syncListItems).toHaveBeenCalledWith(11, { force: true });
      expect(listServiceMock.syncListItems).toHaveBeenCalledWith(22, { force: true });
    });

    it('isolates per-list item failures and reports the failure count', async () => {
      listServiceMock.lists.set([
        { ids: { slug: 'list-a', trakt: 11 } },
        { ids: { slug: 'list-b', trakt: 22 } },
      ]);
      listServiceMock.syncListItems
        .mockRejectedValueOnce(new Error('list fetch failed'))
        .mockResolvedValueOnce([]);

      const failures = await service.syncListItems();

      expect(failures).toBe(1);
      expect(listServiceMock.syncListItems).toHaveBeenCalledWith(22, { force: undefined });
    });
  });

  describe('syncShowsTranslations', () => {
    it('should sync all show translations when language is not English', async () => {
      configSignal.update((cfg) => ({ ...cfg, language: 'de-DE' }));
      const shows = [mockShow(10), mockShow(11)];
      vi.spyOn(service.showService, 'shows').mockReturnValue(shows);

      await service.syncShowsTranslations();

      expect(translationServiceMock.evictOutdatedTranslations).toHaveBeenCalledWith('de-DE');
      expect(translationServiceMock.ensureShowTranslation).toHaveBeenCalledWith(10, {
        language: 'de-DE',
        force: undefined,
      });
      expect(translationServiceMock.ensureShowTranslation).toHaveBeenCalledWith(11, {
        language: 'de-DE',
        force: undefined,
      });
    });

    it('should evict stale translations and skip syncing when language is English', async () => {
      configSignal.update((cfg) => ({ ...cfg, language: 'en-US' }));
      vi.spyOn(service.showService, 'shows').mockReturnValue([mockShow(10)]);

      await service.syncShowsTranslations();

      expect(translationServiceMock.evictOutdatedTranslations).toHaveBeenCalledWith('en-US');
      expect(translationServiceMock.ensureShowTranslation).not.toHaveBeenCalled();
    });

    it('isolates per-show failures and reports the failure count', async () => {
      configSignal.update((cfg) => ({ ...cfg, language: 'de-DE' }));
      vi.spyOn(service.showService, 'shows').mockReturnValue([mockShow(10), mockShow(11)]);
      translationServiceMock.ensureShowTranslation
        .mockRejectedValueOnce(new Error('translation failed'))
        .mockResolvedValueOnce(undefined);

      const result = await service.syncShowsTranslations();

      expect(result).toBe(1);
      expect(translationServiceMock.ensureShowTranslation).toHaveBeenCalledWith(11, {
        language: 'de-DE',
        force: undefined,
      });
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

    it('should skip tmdb and translation when tmdb id missing and language is English', async () => {
      vi.spyOn(service.showService, 'shows').mockReturnValue([mockShow(1)]);

      await service.syncEpisode(1, 2, 3, 'en-US');

      expect(episodeServiceMock.syncEpisode).toHaveBeenCalledWith(1, 2, 3, { force: undefined });
      expect(tmdbServiceMock.syncTmdbEpisode).not.toHaveBeenCalled();
      expect(translationServiceMock.ensureEpisodeTranslation).not.toHaveBeenCalled();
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

    it('skips the library next-episode translations when the language is English', async () => {
      configSignal.update((cfg) => ({ ...cfg, language: 'en-US' }));
      showsProgressOverviewSignal.set({
        '10': { next_episode: { season: 2, number: 4 } },
      });
      listServiceMock.watchlist.set([{ show: { ids: { trakt: 20 } } }]);

      const syncEpisodeSpy = vi.spyOn(service, 'syncEpisode').mockResolvedValue(undefined);

      await service.syncShowsNextEpisodes();

      expect(translationServiceMock.ensureEpisodeTranslation).not.toHaveBeenCalled();
      expect(syncEpisodeSpy).toHaveBeenCalledWith(20, 1, 1, 'en-US', { tier: 1 });
      expect(syncEpisodeSpy).not.toHaveBeenCalledWith(10, 2, 4, 'en-US', expect.anything());
    });

    it('counts isolated per-show translation failures without blocking the rest', async () => {
      const show10 = '10';
      const show11 = '11';
      configSignal.update((cfg) => ({ ...cfg, language: 'de-DE' }));
      showsProgressOverviewSignal.set({
        [show10]: { next_episode: { season: 1, number: 2 } },
        [show11]: { next_episode: { season: 1, number: 2 } },
      });
      translationServiceMock.ensureEpisodeTranslation
        .mockRejectedValueOnce(new Error('translation failed'))
        .mockResolvedValueOnce(undefined);

      const result = await service.syncShowsNextEpisodes();

      expect(result).toBe(1);
      expect(translationServiceMock.ensureEpisodeTranslation).toHaveBeenCalledWith(11, 1, 2, {
        language: 'de-DE',
        force: undefined,
      });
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

  describe('syncWatchlistEpisode', () => {
    it('does not request season 1 episode 1 for a show that has not aired yet', async () => {
      const syncEpisodeSpy = vi.spyOn(service, 'syncEpisode').mockResolvedValue(undefined);
      const show = { ...mockShow(20, 20), aired_episodes: 0 };

      const result = await service.syncWatchlistEpisode(show as never, 'de');

      expect(syncEpisodeSpy).not.toHaveBeenCalled();
      expect(result).toBeUndefined();
    });

    it('requests season 1 episode 1 with Tier 1 retention once the show has aired episodes', async () => {
      const syncEpisodeSpy = vi.spyOn(service, 'syncEpisode').mockResolvedValue(undefined);
      const show = { ...mockShow(20, 20), aired_episodes: 12 };

      await service.syncWatchlistEpisode(show as never, 'de', { force: true });

      expect(syncEpisodeSpy).toHaveBeenCalledWith(20, 1, 1, 'de', { force: true, tier: 1 });
    });

    it('requests season 1 episode 1 with Tier 1 retention when the aired episode count is unknown', async () => {
      const syncEpisodeSpy = vi.spyOn(service, 'syncEpisode').mockResolvedValue(undefined);

      await service.syncWatchlistEpisode(mockShow(20, 20) as never, 'de');

      expect(syncEpisodeSpy).toHaveBeenCalledWith(20, 1, 1, 'de', { tier: 1 });
    });

    it('completes when the episode sync resolves empty (404 placeholder)', async () => {
      vi.spyOn(service, 'syncEpisode').mockResolvedValue(undefined);

      const result = await service.syncWatchlistEpisode(
        { ...mockShow(20, 20), aired_episodes: 1 } as never,
        'de',
      );

      expect(result).toBeUndefined();
    });

    it('still propagates a non-404 failure so it is counted', async () => {
      vi.spyOn(service, 'syncEpisode').mockRejectedValue(
        new HttpErrorResponse({ status: 500, statusText: 'Server Error' }),
      );

      await expect(
        service.syncWatchlistEpisode({ ...mockShow(20, 20), aired_episodes: 1 } as never, 'de'),
      ).rejects.toBeInstanceOf(HttpErrorResponse);
    });
  });

  describe('removeUnused', () => {
    it('should inspect existing shows and evict orphaned translations, episodes, and progress', async () => {
      const getShowsSpy = vi.spyOn(service.showService, 'shows').mockReturnValue([mockShow(1)]);
      listServiceMock.watchlist.set([{ show: mockShow(2) }]);

      await service.removeUnused();

      expect(getShowsSpy).toHaveBeenCalled();
      expect(translationServiceMock.removeOrphanedTranslations).toHaveBeenCalledWith([1]);
      expect(episodeServiceMock.removeOrphanedEpisodes).toHaveBeenCalledWith([1], [2]);
      expect(showServiceMock.removeOrphanedProgress).toHaveBeenCalledWith([1]);
    });
  });

  describe('syncShowsProgress', () => {
    it('bulk-syncs the progress overview query via ShowService', async () => {
      await service.syncShowsProgress();

      expect(service.showService.syncShowsProgress).toHaveBeenCalled();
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
      expect(configSyncMock).toHaveBeenCalledWith({ force: true });
      expect(syncShowsProgressSpy).toHaveBeenCalled();
      expect(syncShowsTranslationsSpy).toHaveBeenCalled();
      expect(syncListItemsSpy).toHaveBeenCalled();
      expect(syncShowsNextEpisodesSpy).toHaveBeenCalled();
      expect(removeUnusedSpy).toHaveBeenCalled();
      expect(localStorageServiceMock.setObject).toHaveBeenCalledWith(
        LocalStorage.LAST_ACTIVITY,
        activity,
      );
      expect(snackBarMock.open.mock.calls.map(([message]) => message)).toEqual([
        'Sync started',
        'Sync complete',
      ]);
      expect(service.isSyncing()).toBe(false);
    });

    it('defers remaining SyncDataService list signal publishes until the sync finishes', async () => {
      const activity = lastActivity('2024-05-01T00:00:00.000Z');

      await service.sync(activity, { force: true, showSyncingSnackbar: true });

      expect(showServiceMock.syncShowsWatched).toHaveBeenCalled();
      expect(showServiceMock.syncShowsHidden).toHaveBeenCalled();
      expect(listServiceMock.syncWatchlist).toHaveBeenCalled();
      expect(listServiceMock.syncLists).toHaveBeenCalled();
      expect(favoritesSyncable.sync).toHaveBeenCalledWith(
        expect.objectContaining({ deferPublish: true }),
      );
      expect(configSyncMock).toHaveBeenCalledWith(expect.objectContaining({ deferPublish: true }));

      expect(favoritesSyncable.flush).toHaveBeenCalledTimes(2);
      expect(configFlushMock).toHaveBeenCalledTimes(2);
    });

    it('summarizes a partial failure and keeps syncing the remaining data', async () => {
      const activity = lastActivity('2024-05-01T00:00:00.000Z');
      showServiceMock.syncShowsWatched.mockRejectedValueOnce(new Error('sync failed'));

      await service.sync(activity, { force: true, showSyncingSnackbar: true });

      expect(showServiceMock.syncShowsHidden).toHaveBeenCalled();
      expect(configSyncMock).not.toHaveBeenCalledWith({ force: true });
      expect(localStorageServiceMock.setObject).not.toHaveBeenCalledWith(
        LocalStorage.LAST_ACTIVITY,
        activity,
      );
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
      expect(configSyncMock).toHaveBeenCalledWith({ force: true });
      expect(configSignal().lastFetchedAt.sync).not.toBe(new Date(0).toISOString());
      expect(localStorageServiceMock.setObject).not.toHaveBeenCalledWith(
        LocalStorage.LAST_ACTIVITY,
        activity,
      );
    });

    it('records the store version when only isolated items failed', async () => {
      const activity = lastActivity('2024-05-01T00:00:00.000Z');
      configSignal.update((cfg) => ({ ...cfg, language: 'de-DE' }));
      vi.spyOn(service.showService, 'shows').mockReturnValue([mockShow(10)]);
      translationServiceMock.ensureShowTranslation.mockRejectedValueOnce(
        new Error('translation failed'),
      );
      (service as unknown as { recordStoreVersionOnSuccess: boolean }).recordStoreVersionOnSuccess =
        true;

      await service.sync(activity, { force: true, showSyncingSnackbar: true });

      expect(localStorageServiceMock.setObject).toHaveBeenCalledWith(
        SYNC_STORE_KEY,
        SYNC_STORE_VERSION,
      );
    });

    it('records nothing when a top-level batch fails', async () => {
      const activity = lastActivity('2024-05-01T00:00:00.000Z');
      showServiceMock.syncShowsWatched.mockRejectedValueOnce(new Error('sync failed'));
      (service as unknown as { recordStoreVersionOnSuccess: boolean }).recordStoreVersionOnSuccess =
        true;
      vi.mocked(localStorageServiceMock.setObject).mockClear();

      await service.sync(activity, { force: true, showSyncingSnackbar: true });

      expect(localStorageServiceMock.setObject).not.toHaveBeenCalled();
      expect(configSyncMock).not.toHaveBeenCalledWith({ force: true });
    });

    it('summarizes a failure from a later sync batch', async () => {
      const activity = lastActivity('2024-05-01T00:00:00.000Z');
      vi.spyOn(service, 'syncListItems').mockRejectedValue(new Error('list items failed'));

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
      localStorageServiceMock.getObject.mockImplementation((key: string) => {
        if (key === LocalStorage.LAST_ACTIVITY) return previousActivity;
        return [];
      });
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
    it('should clear every cache including translations while keeping config and favorites', async () => {
      const activity = lastActivity('2024-03-01T00:00:00.000Z');
      vi.spyOn(service, 'fetchLastActivity').mockResolvedValue(activity);
      const syncSpy = vi.spyOn(service, 'sync').mockResolvedValue();
      const resetSpy = vi.spyOn(service, 'resetSubjects');

      await service.syncAll({ showSyncingSnackbar: true });

      expect(resetSpy).toHaveBeenCalled();
      expect(Storage.prototype.removeItem).toHaveBeenCalledWith(LocalStorage.SHOWS_WATCHED);
      expect(Storage.prototype.removeItem).toHaveBeenCalledWith(LocalStorage.SHOWS_TRANSLATIONS);
      expect(Storage.prototype.removeItem).toHaveBeenCalledWith(
        LocalStorage.SHOWS_EPISODES_TRANSLATIONS,
      );
      expect(Storage.prototype.removeItem).toHaveBeenCalledWith(
        LocalStorage.SHOWS_PROGRESS_OVERVIEW,
      );
      expect(Storage.prototype.removeItem).not.toHaveBeenCalledWith(LocalStorage.CONFIG);
      expect(Storage.prototype.removeItem).not.toHaveBeenCalledWith(LocalStorage.FAVORITES);
      expect(Storage.prototype.removeItem).not.toHaveBeenCalledWith(SYNC_STORE_KEY);
      expect(syncSpy).toHaveBeenCalledWith(activity, {
        showSyncingSnackbar: true,
        force: true,
      });
    });
  });

  describe('discardOutdatedStores', () => {
    it('discards sync caches when outdated and leaves the version to the sync', () => {
      localStorageServiceMock.getObject.mockReturnValue(undefined);
      const resetSpy = vi.spyOn(service, 'resetSubjects');

      const migrated = service.discardOutdatedStores();

      expect(migrated).toBe(true);
      expect(resetSpy).toHaveBeenCalled();
      expect(Storage.prototype.removeItem).toHaveBeenCalledWith(LocalStorage.SHOWS_WATCHED);
      expect(Storage.prototype.removeItem).toHaveBeenCalledWith(LocalStorage.SHOWS_TRANSLATIONS);
      expect(Storage.prototype.removeItem).toHaveBeenCalledWith(
        LocalStorage.SHOWS_EPISODES_TRANSLATIONS,
      );
      expect(Storage.prototype.removeItem).toHaveBeenCalledWith(
        LocalStorage.SHOWS_PROGRESS_OVERVIEW,
      );
      expect(Storage.prototype.removeItem).not.toHaveBeenCalledWith(LocalStorage.CONFIG);
      expect(Storage.prototype.removeItem).not.toHaveBeenCalledWith(LocalStorage.FAVORITES);
      expect(localStorageServiceMock.setObject).not.toHaveBeenCalledWith(
        SYNC_STORE_KEY,
        SYNC_STORE_VERSION,
      );
    });

    it('keeps caches when the stored version is current', () => {
      localStorageServiceMock.getObject.mockReturnValue(SYNC_STORE_VERSION);
      vi.mocked(Storage.prototype.removeItem).mockClear();

      const migrated = service.discardOutdatedStores();

      expect(migrated).toBe(false);
      expect(Storage.prototype.removeItem).not.toHaveBeenCalled();
      expect(localStorageServiceMock.setObject).not.toHaveBeenCalledWith(
        SYNC_STORE_KEY,
        SYNC_STORE_VERSION,
      );
    });
  });

  describe('upgrade sync', () => {
    it('forces a full sync on login and records the store version on success', async () => {
      const activity = lastActivity('2024-05-01T00:00:00.000Z');
      (service as unknown as { upgradePending: boolean }).upgradePending = true;
      vi.spyOn(service, 'fetchLastActivity').mockResolvedValue(activity);

      await vi.waitFor(() => {
        expect(localStorageServiceMock.setObject).toHaveBeenCalledWith(
          LocalStorage.LAST_ACTIVITY,
          activity,
        );
      });

      expect(localStorageServiceMock.setObject).toHaveBeenCalledWith(
        SYNC_STORE_KEY,
        SYNC_STORE_VERSION,
      );
    });

    it('does not record the store version when the forced upgrade sync fails', async () => {
      (service as unknown as { recordStoreVersionOnSuccess: boolean }).recordStoreVersionOnSuccess =
        true;
      showServiceMock.syncShowsWatched.mockRejectedValueOnce(new Error('sync failed'));

      await service.sync(lastActivity('2024-05-01T00:00:00.000Z'));

      expect(localStorageServiceMock.setObject).not.toHaveBeenCalledWith(
        SYNC_STORE_KEY,
        SYNC_STORE_VERSION,
      );
    });
  });
});
