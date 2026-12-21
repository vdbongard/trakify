import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { SyncStepsService } from './sync-steps.service';
import { TmdbService } from '../../pages/shows/data/tmdb.service';
import { ConfigService } from './config.service';
import { ShowService } from '../../pages/shows/data/show.service';
import { ShowProgressCacheService } from '../../pages/shows/data/show-progress-cache.service';
import { ListService } from '../../pages/lists/data/list.service';
import { EpisodeService } from '../../pages/shows/data/episode.service';
import { TranslationService } from '../../pages/shows/data/translation.service';

describe('SyncStepsService', () => {
  let service: SyncStepsService;
  let queryClient: QueryClient;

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
    lastFetchedAt: { sync: string; showProgress: Record<string, string> };
  }>;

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

  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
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
      lastFetchedAt: { sync: new Date().toISOString(), showProgress: {} },
    });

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
        { provide: TmdbService, useValue: tmdbServiceMock },
        { provide: ShowService, useValue: showServiceMock },
        { provide: ShowProgressCacheService, useValue: showServiceMock },
        {
          provide: ConfigService,
          useValue: { config: { signal: configSignal, sync: vi.fn(() => Promise.resolve()) } },
        },
        { provide: ListService, useValue: listServiceMock },
        { provide: EpisodeService, useValue: episodeServiceMock },
        { provide: TranslationService, useValue: translationServiceMock },
      ],
    });

    service = TestBed.inject(SyncStepsService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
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
      showServiceMock.shows.mockReturnValue([mockShow(10), mockShow(11)]);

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
      showServiceMock.shows.mockReturnValue([mockShow(10)]);

      await service.syncShowsTranslations();

      expect(translationServiceMock.evictOutdatedTranslations).toHaveBeenCalledWith('en-US');
      expect(translationServiceMock.ensureShowTranslation).not.toHaveBeenCalled();
    });

    it('isolates per-show failures and reports the failure count', async () => {
      configSignal.update((cfg) => ({ ...cfg, language: 'de-DE' }));
      showServiceMock.shows.mockReturnValue([mockShow(10), mockShow(11)]);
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
      showServiceMock.shows.mockReturnValue([mockShow(1, 99)]);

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
      showServiceMock.shows.mockReturnValue([mockShow(1)]);

      await service.syncEpisode(1, 2, 3, 'en-US');

      expect(episodeServiceMock.syncEpisode).toHaveBeenCalledWith(1, 2, 3, { force: undefined });
      expect(tmdbServiceMock.syncTmdbEpisode).not.toHaveBeenCalled();
      expect(translationServiceMock.ensureEpisodeTranslation).not.toHaveBeenCalled();
    });
  });

  describe('syncShowsNextEpisodes', () => {
    it('should sync only the next episode translations and the watchlist episodes', async () => {
      configSignal.update((cfg) => ({ ...cfg, language: 'de-DE' }));
      showServiceMock.shows.mockReturnValue([mockShow(10, 10), mockShow(20)]);
      showsProgressOverviewSignal.set({ '10': { next_episode: { season: 2, number: 4 } } });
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
      showsProgressOverviewSignal.set({ '10': { next_episode: { season: 2, number: 4 } } });
      listServiceMock.watchlist.set([{ show: { ids: { trakt: 20 } } }]);

      const syncEpisodeSpy = vi.spyOn(service, 'syncEpisode').mockResolvedValue(undefined);

      await service.syncShowsNextEpisodes();

      expect(translationServiceMock.ensureEpisodeTranslation).not.toHaveBeenCalled();
      expect(syncEpisodeSpy).toHaveBeenCalledWith(20, 1, 1, 'en-US', { tier: 1 });
      expect(syncEpisodeSpy).not.toHaveBeenCalledWith(10, 2, 4, 'en-US', expect.anything());
    });

    it('counts isolated per-show translation failures without blocking the rest', async () => {
      configSignal.update((cfg) => ({ ...cfg, language: 'de-DE' }));
      showsProgressOverviewSignal.set({
        '10': { next_episode: { season: 1, number: 2 } },
        '11': { next_episode: { season: 1, number: 2 } },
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
      showServiceMock.shows.mockReturnValue([mockShow(1)]);
      listServiceMock.watchlist.set([{ show: mockShow(2) }]);

      await service.removeUnused();

      expect(showServiceMock.shows).toHaveBeenCalled();
      expect(translationServiceMock.removeOrphanedTranslations).toHaveBeenCalledWith([1]);
      expect(episodeServiceMock.removeOrphanedEpisodes).toHaveBeenCalledWith([1], [2]);
      expect(showServiceMock.removeOrphanedProgress).toHaveBeenCalledWith([1]);
    });
  });

  describe('syncShowsProgress', () => {
    it('bulk-syncs the progress overview query via ShowService', async () => {
      await service.syncShowsProgress();

      expect(showServiceMock.syncShowsProgress).toHaveBeenCalled();
    });
  });
});
