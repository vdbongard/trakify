import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { EMPTY, of, Subject, throwError } from 'rxjs';
import { ExecuteService } from './execute.service';
import { EpisodeOptimisticService } from '@services/mutations/episode-optimistic.service';
import { TmdbService } from '../../pages/shows/data/tmdb.service';
import { ShowService } from '../../pages/shows/data/show.service';
import { ShowProgressCacheService } from '../../pages/shows/data/show-progress-cache.service';
import { ShowApiService } from '../../pages/shows/data/show.api.service';
import { ConfigService } from './config.service';
import { ListService } from '../../pages/lists/data/list.service';
import { ListApiService } from '../../pages/lists/data/list.api.service';
import { EpisodeService } from '../../pages/shows/data/episode.service';
import { EpisodeApiService } from '../../pages/shows/data/episode.api.service';
import { TranslationService } from '../../pages/shows/data/translation.service';
import { DialogService } from './dialog.service';
import { SyncService } from './sync.service';
import { SeasonService } from '../../pages/shows/data/season.service';
import { SeasonApiService } from '../../pages/shows/data/season.api.service';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { queryKeys } from '@shared/query-keys';
import type { Episode } from '@type/trakt/episode';
import type { ShowProgress } from '@type/trakt/progress';

describe('ExecuteService', () => {
  let service: ExecuteService;
  let episodeOptimistic: EpisodeOptimisticService;

  let queryClient: QueryClient;
  let invalidateQueriesSpy: ReturnType<typeof vi.spyOn>;
  let setQueryDataSpy: ReturnType<typeof vi.spyOn>;

  let snackBarMock: {
    open: ReturnType<typeof vi.fn>;
  };

  let showServiceMock: {
    addShowAsSeen: ReturnType<typeof vi.fn>;
    removeShowAsSeen: ReturnType<typeof vi.fn>;
    addShowHidden: ReturnType<typeof vi.fn>;
    removeShowHidden: ReturnType<typeof vi.fn>;
    removeShowWatched: ReturnType<typeof vi.fn>;
    removeShowProgress: ReturnType<typeof vi.fn>;
    removeFavorite: ReturnType<typeof vi.fn>;
    addFavorite: ReturnType<typeof vi.fn>;
    isFavorite: ReturnType<typeof vi.fn>;
    markShowSeen: ReturnType<typeof vi.fn>;
    markShowWatched: ReturnType<typeof vi.fn>;
    markSeasonSeen: ReturnType<typeof vi.fn>;
    unmarkSeasonSeen: ReturnType<typeof vi.fn>;
    updateShowsHidden: ReturnType<typeof vi.fn>;
    getShowWatchedIndex: ReturnType<typeof vi.fn>;
    getShowProgress: ReturnType<typeof vi.fn>;
    markEpisodeSeen: ReturnType<typeof vi.fn>;
    unmarkEpisodeSeen: ReturnType<typeof vi.fn>;
    setNextEpisode: ReturnType<typeof vi.fn>;
    clearNextEpisode: ReturnType<typeof vi.fn>;
    syncShowProgress: ReturnType<typeof vi.fn>;
    showsHidden: WritableSignal<unknown[]>;
  };

  let listServiceMock: {
    addToWatchlistOptimistically: ReturnType<typeof vi.fn>;
    removeFromWatchlistOptimistically: ReturnType<typeof vi.fn>;
    addToWatchlist: ReturnType<typeof vi.fn>;
    removeFromWatchlist: ReturnType<typeof vi.fn>;
    removeList: ReturnType<typeof vi.fn>;
    syncWatchlist: ReturnType<typeof vi.fn>;
    syncLists: ReturnType<typeof vi.fn>;
  };

  let syncServiceMock: {
    syncNew: ReturnType<typeof vi.fn>;
    syncShowTranslation: ReturnType<typeof vi.fn>;
    syncEpisode: ReturnType<typeof vi.fn>;
  };

  let translationServiceMock: {
    removeShowTranslation: ReturnType<typeof vi.fn>;
    removeShowsEpisodesTranslation: ReturnType<typeof vi.fn>;
  };

  let episodeServiceMock: {
    addEpisode: ReturnType<typeof vi.fn>;
    removeEpisode: ReturnType<typeof vi.fn>;
    removeShowsEpisodes: ReturnType<typeof vi.fn>;
    getEpisodeProgress: ReturnType<typeof vi.fn>;
    fetchEpisode: ReturnType<typeof vi.fn>;
    getEpisodeFromEpisodeFull: ReturnType<typeof vi.fn>;
  };

  let tmdbServiceMock: {
    removeShow: ReturnType<typeof vi.fn>;
    getTmdbEpisode: ReturnType<typeof vi.fn>;
    ensureTmdbShow: ReturnType<typeof vi.fn>;
    refreshTmdbShow: ReturnType<typeof vi.fn>;
    ensureTmdbSeason: ReturnType<typeof vi.fn>;
  };

  let dialogServiceMock: {
    confirm: ReturnType<typeof vi.fn>;
  };

  let seasonServiceMock: {
    getSeasonFromNumber: ReturnType<typeof vi.fn>;
    getSeasonProgress: ReturnType<typeof vi.fn>;
    addSeason: ReturnType<typeof vi.fn>;
    removeSeason: ReturnType<typeof vi.fn>;
  };

  const show = {
    ids: {
      trakt: 7,
      tmdb: 77,
    },
  } as never;

  const episode = {
    season: 1,
    number: 2,
  } as never;

  const season = {
    number: 1,
  } as never;

  beforeEach(() => {
    snackBarMock = {
      open: vi.fn(() => ({
        dismiss: vi.fn(),
        onAction: vi.fn(() => EMPTY),
      })),
    };

    showServiceMock = {
      addShowAsSeen: vi.fn(() => of({ not_found: { shows: [] } })),
      removeShowAsSeen: vi.fn(() => of({ not_found: { shows: [] } })),
      addShowHidden: vi.fn(() => of({ not_found: { shows: [] } })),
      removeShowHidden: vi.fn(() => of({ not_found: { shows: [] } })),
      removeShowWatched: vi.fn(),
      removeShowProgress: vi.fn(),
      removeFavorite: vi.fn(),
      addFavorite: vi.fn(),
      isFavorite: vi.fn(() => false),
      markShowSeen: vi.fn(),
      markShowWatched: vi.fn(),
      markSeasonSeen: vi.fn(),
      unmarkSeasonSeen: vi.fn(),
      updateShowsHidden: vi.fn(),
      getShowWatchedIndex: vi.fn(() => -1),
      getShowProgress: vi.fn(() => undefined),
      markEpisodeSeen: vi.fn(() => false),
      unmarkEpisodeSeen: vi.fn(),
      setNextEpisode: vi.fn(),
      clearNextEpisode: vi.fn(),
      syncShowProgress: vi.fn(() => Promise.resolve(undefined)),
      showsHidden: signal([]),
    };

    listServiceMock = {
      addToWatchlistOptimistically: vi.fn(),
      removeFromWatchlistOptimistically: vi.fn(),
      addToWatchlist: vi.fn(() => of({ not_found: { shows: [] } })),
      removeFromWatchlist: vi.fn(() => of({ not_found: { shows: [] } })),
      removeList: vi.fn(() => of(undefined)),
      syncWatchlist: vi.fn(() => Promise.resolve([])),
      syncLists: vi.fn(() => Promise.resolve([])),
    };

    syncServiceMock = {
      syncNew: vi.fn(async () => undefined),
      syncShowTranslation: vi.fn(() => Promise.resolve()),
      syncEpisode: vi.fn(() => Promise.resolve()),
    };

    translationServiceMock = {
      removeShowTranslation: vi.fn(),
      removeShowsEpisodesTranslation: vi.fn(),
    };

    episodeServiceMock = {
      addEpisode: vi.fn(() => of({ not_found: { episodes: [] } })),
      removeEpisode: vi.fn(() => of({ not_found: { episodes: [] } })),
      removeShowsEpisodes: vi.fn(),
      getEpisodeProgress: vi.fn(),
      fetchEpisode: vi.fn(() => Promise.resolve(undefined)),
      getEpisodeFromEpisodeFull: vi.fn(),
    };

    tmdbServiceMock = {
      removeShow: vi.fn(),
      getTmdbEpisode: vi.fn(),
      ensureTmdbShow: vi.fn(() => Promise.resolve(undefined)),
      refreshTmdbShow: vi.fn(() => Promise.resolve(undefined)),
      ensureTmdbSeason: vi.fn(() => Promise.resolve(undefined)),
    };

    dialogServiceMock = {
      confirm: vi.fn(async () => true),
    };

    seasonServiceMock = {
      getSeasonFromNumber: vi.fn(() => Promise.resolve(season)),
      getSeasonProgress: vi.fn(),
      addSeason: vi.fn(() => of({ not_found: { shows: [] } })),
      removeSeason: vi.fn(() => of({ not_found: { shows: [] } })),
    };

    const configServiceMock = {
      config: {
        signal: signal({
          language: 'en-US',
        }),
      },
    };

    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    invalidateQueriesSpy = vi.spyOn(queryClient, 'invalidateQueries');
    setQueryDataSpy = vi.spyOn(queryClient, 'setQueryData');

    TestBed.configureTestingModule({
      providers: [
        provideTanStackQuery(() => queryClient),
        { provide: MatSnackBar, useValue: snackBarMock },
        { provide: TmdbService, useValue: tmdbServiceMock },
        { provide: ShowService, useValue: showServiceMock },
        { provide: ShowProgressCacheService, useValue: showServiceMock },
        { provide: ShowApiService, useValue: showServiceMock },
        { provide: ConfigService, useValue: configServiceMock },
        { provide: ListService, useValue: listServiceMock },
        { provide: ListApiService, useValue: listServiceMock },
        { provide: EpisodeService, useValue: episodeServiceMock },
        { provide: EpisodeApiService, useValue: episodeServiceMock },
        { provide: TranslationService, useValue: translationServiceMock },
        { provide: DialogService, useValue: dialogServiceMock },
        { provide: SyncService, useValue: syncServiceMock },
        { provide: SeasonService, useValue: seasonServiceMock },
        { provide: SeasonApiService, useValue: seasonServiceMock },
      ],
    });

    service = TestBed.inject(ExecuteService);
    episodeOptimistic = TestBed.inject(EpisodeOptimisticService);
  });

  afterEach(() => {
    queryClient.clear();
    vi.restoreAllMocks();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('addShow', () => {
    it('should skip when confirm is rejected', async () => {
      dialogServiceMock.confirm.mockResolvedValue(false);

      await service.addShow(show, { showConfirm: true });

      expect(dialogServiceMock.confirm).toHaveBeenCalled();
      expect(showServiceMock.addShowAsSeen).not.toHaveBeenCalled();
    });

    it('should add show and run sync when request succeeds', async () => {
      await service.addShow(show);

      expect(showServiceMock.addShowAsSeen).toHaveBeenCalledWith(show);
      expect(syncServiceMock.syncNew).toHaveBeenCalled();
    });

    it('should report not found and skip sync when trakt add returns missing shows', async () => {
      showServiceMock.addShowAsSeen.mockReturnValueOnce(of({ not_found: { shows: [show] } }));

      await service.addShow(show);

      expect(syncServiceMock.syncNew).not.toHaveBeenCalled();
      expect(snackBarMock.open).toHaveBeenCalledWith('Show(s) not found', 'Reload', {
        duration: 6000,
      });
    });
  });

  describe('removeShow', () => {
    it('should skip when confirm is rejected', async () => {
      dialogServiceMock.confirm.mockResolvedValue(false);

      await service.removeShow(show, { showConfirm: true });

      expect(dialogServiceMock.confirm).toHaveBeenCalled();
      expect(showServiceMock.removeShowAsSeen).not.toHaveBeenCalled();
    });

    it('should remove related local show data on success', async () => {
      await service.removeShow(show, { showConfirm: false });

      expect(showServiceMock.removeShowAsSeen).toHaveBeenCalledWith(show);
      expect(showServiceMock.removeShowWatched).toHaveBeenCalledWith(show);
      expect(tmdbServiceMock.removeShow).toHaveBeenCalledWith(77);
      expect(translationServiceMock.removeShowTranslation).toHaveBeenCalledWith(7);
      expect(episodeServiceMock.removeShowsEpisodes).toHaveBeenCalledWith(show);
      expect(translationServiceMock.removeShowsEpisodesTranslation).toHaveBeenCalledWith(show);
      expect(showServiceMock.removeShowProgress).toHaveBeenCalledWith(7);
      expect(showServiceMock.removeFavorite).toHaveBeenCalledWith(show);
    });

    it('should report not found and skip TMDB/translation cleanup while restoring favorite when trakt remove returns missing shows', async () => {
      showServiceMock.isFavorite.mockReturnValueOnce(true);
      showServiceMock.removeShowAsSeen.mockReturnValueOnce(of({ not_found: { shows: [show] } }));

      await service.removeShow(show, { showConfirm: false });

      expect(tmdbServiceMock.removeShow).not.toHaveBeenCalled();
      expect(showServiceMock.addFavorite).toHaveBeenCalledWith(show);
      expect(snackBarMock.open).toHaveBeenCalledWith('Show(s) not found', 'Reload', {
        duration: 6000,
      });
    });
  });

  describe('addEpisode', () => {
    it('should return true when add succeeds', async () => {
      const optimisticSpy = vi
        .spyOn(episodeOptimistic, 'addEpisodeOptimistically')
        .mockResolvedValue(undefined);

      const result = await service.addEpisode(episode, show);

      expect(result).toBe(true);
      expect(optimisticSpy).toHaveBeenCalled();
      expect(episodeServiceMock.addEpisode).toHaveBeenCalledWith(episode, expect.any(Date), {});
    });

    it('tracks pending mutation in QueryClient until the add history request succeeds', async () => {
      const response = new Subject<{ not_found: { episodes: never[] } }>();
      episodeServiceMock.addEpisode.mockReturnValue(response);
      vi.spyOn(episodeOptimistic, 'addEpisodeOptimistically').mockResolvedValue(undefined);

      const promise = service.addEpisode(episode, show);

      await vi.waitFor(() => {
        expect(episodeServiceMock.addEpisode).toHaveBeenCalled();
      });
      expect(queryClient.isMutating()).toBe(1);
      response.next({ not_found: { episodes: [] } });
      const result = await promise;
      expect(result).toBe(true);
      expect(queryClient.isMutating()).toBe(0);
    });
  });

  describe('history invalidation', () => {
    it('invalidates History (trimmed to page 1) and Stats after an Episode is marked as seen', async () => {
      vi.spyOn(episodeOptimistic, 'addEpisodeOptimistically').mockResolvedValue(undefined);

      await service.addEpisode(episode, show);

      expect(setQueryDataSpy).toHaveBeenCalledWith(queryKeys.history(), expect.any(Function));
      expect(invalidateQueriesSpy).toHaveBeenCalledWith({
        queryKey: queryKeys.history(),
      });
      expect(invalidateQueriesSpy).toHaveBeenCalledWith({
        queryKey: queryKeys.stats(),
      });
    });

    it('keeps History and Stats untouched when Trakt does not know the Episode', async () => {
      episodeServiceMock.addEpisode.mockReturnValueOnce(of({ not_found: { episodes: [episode] } }));
      vi.spyOn(episodeOptimistic, 'addEpisodeOptimistically').mockResolvedValue(undefined);

      await service.addEpisode(episode, show);

      expect(invalidateQueriesSpy).not.toHaveBeenCalled();
    });

    it('invalidates History (trimmed to page 1) and Stats after an Episode is marked as unseen', async () => {
      vi.spyOn(episodeOptimistic, 'removeEpisodeOptimistically').mockImplementation(
        () => undefined,
      );

      await service.removeEpisode(episode, show);

      expect(setQueryDataSpy).toHaveBeenCalledWith(queryKeys.history(), expect.any(Function));
      expect(invalidateQueriesSpy).toHaveBeenCalledWith({
        queryKey: queryKeys.history(),
      });
      expect(invalidateQueriesSpy).toHaveBeenCalledWith({
        queryKey: queryKeys.stats(),
      });
    });
  });

  describe('removeEpisode', () => {
    it('should call remove endpoint and optimistic updater', async () => {
      const optimisticSpy = vi
        .spyOn(episodeOptimistic, 'removeEpisodeOptimistically')
        .mockImplementation(() => undefined);

      const result = await service.removeEpisode(episode, show);

      expect(result).toBe(true);
      expect(optimisticSpy).toHaveBeenCalledWith(episode, show);
      expect(episodeServiceMock.removeEpisode).toHaveBeenCalledWith(episode, {});
    });

    it('tracks pending mutation in QueryClient until the remove request succeeds', async () => {
      const response = new Subject<{ not_found: { episodes: never[] } }>();
      episodeServiceMock.removeEpisode.mockReturnValue(response);

      const promise = service.removeEpisode(episode, show);

      await vi.waitFor(() => {
        expect(episodeServiceMock.removeEpisode).toHaveBeenCalled();
      });
      expect(queryClient.isMutating()).toBe(1);
      response.next({ not_found: { episodes: [] } });
      const result = await promise;
      expect(result).toBe(true);
      expect(queryClient.isMutating()).toBe(0);
    });
  });

  describe('optimistic episode updates go through the unified store', () => {
    let progress: ShowProgress;

    const episodeFull3 = {
      ids: { trakt: 30 },
      number: 3,
      season: 1,
      title: 'Ep 3',
      first_aired: '2020-01-03',
    } as never;

    beforeEach(() => {
      progress = {
        aired: 10,
        completed: 5,
        last_episode: null,
        last_watched_at: null,
        next_episode: { ids: { trakt: 20 }, season: 1, number: 2, title: 'Ep 2' },
        reset_at: null,
        seasons: [
          {
            number: 1,
            aired: 10,
            completed: 5,
            episodes: [
              { number: 1, completed: true, last_watched_at: '2020-01-01' },
              { number: 2, completed: false, last_watched_at: null },
            ],
          },
        ],
      } as unknown as ShowProgress;

      showServiceMock.getShowWatchedIndex = vi.fn(() => 0);
      showServiceMock.markEpisodeSeen = vi.fn(() => true);
      showServiceMock.getShowProgress = vi.fn(() => progress);
      episodeServiceMock.fetchEpisode = vi.fn(() => Promise.resolve(episodeFull3));
      episodeServiceMock.getEpisodeFromEpisodeFull = vi.fn((episode: Episode) => ({
        ids: episode.ids,
        number: episode.number,
        season: episode.season,
        title: episode.title,
      }));
      tmdbServiceMock.getTmdbEpisode = vi.fn(() => ({ season_number: 1, episode_number: 3 }));
    });

    it('should delegate the mark and converge to the fetched next episode', async () => {
      await service.addEpisode(episode, show);

      expect(showServiceMock.markEpisodeSeen).toHaveBeenCalledWith(show, episode);
      expect(showServiceMock.setNextEpisode).toHaveBeenCalledWith(show, {
        ids: { trakt: 30 },
        number: 3,
        season: 1,
        title: 'Ep 3',
      });
    });

    it('should skip the next-episode fetch when the mark did not advance', async () => {
      const pastEpisode = { ids: { trakt: 10 }, season: 1, number: 1 } as unknown as Episode;
      showServiceMock.markEpisodeSeen = vi.fn(() => false);
      await service.addEpisode(pastEpisode, show);

      expect(showServiceMock.markEpisodeSeen).toHaveBeenCalledWith(show, pastEpisode);
      expect(episodeServiceMock.fetchEpisode).not.toHaveBeenCalled();
    });

    it('should delegate unmark through the unified store', async () => {
      await service.removeEpisode(episode, show);

      expect(showServiceMock.unmarkEpisodeSeen).toHaveBeenCalledWith(show, episode);
    });

    it('should clear the next episode when the show ends', async () => {
      tmdbServiceMock.getTmdbEpisode = vi.fn(() => undefined);
      tmdbServiceMock.ensureTmdbShow = vi.fn(() =>
        Promise.resolve({ seasons: [{ season_number: 1, episode_count: 10 }] } as never),
      );

      await service.addEpisode(episode, show);

      expect(showServiceMock.clearNextEpisode).toHaveBeenCalledWith(show);
    });

    it('still sends the Trakt request for a Show without a TMDB id', async () => {
      const showWithoutTmdb = { ids: { trakt: 7, tmdb: null } } as never;
      tmdbServiceMock.getTmdbEpisode = vi.fn(() => {
        throw Error('Tmdb id is empty (getTmdbEpisode)');
      });
      tmdbServiceMock.ensureTmdbShow = vi.fn(() => {
        throw Error('Tmdb id is empty');
      });

      const result = await service.addEpisode(episode, showWithoutTmdb);

      expect(episodeServiceMock.addEpisode).toHaveBeenCalled();
      expect(result).toBe(true);
    });

    it('should resolve when the tmdb lookahead fetch fails', async () => {
      tmdbServiceMock.getTmdbEpisode = vi.fn(() => undefined);
      tmdbServiceMock.ensureTmdbShow = vi.fn(() => Promise.reject(new Error('tmdb down')));

      await service.addEpisode(episode, show);

      expect(showServiceMock.markEpisodeSeen).toHaveBeenCalledWith(show, episode);
    }, 1000);
  });

  describe('adding the first episode of a watchlist show', () => {
    const firstEpisode = { ids: { trakt: 10 }, season: 1, number: 1 } as unknown as Episode;

    it('marks through the unified store, keeps the watchlist entry and syncs', async () => {
      const detailProgress = {
        aired: 10,
        completed: 0,
        last_watched_at: null,
        next_episode: { ids: { trakt: 20 }, season: 1, number: 1, title: 'Ep 1' },
        reset_at: null,
        seasons: [
          {
            number: 1,
            aired: 10,
            completed: 0,
            episodes: [{ number: 1, completed: false, last_watched_at: null }],
          },
        ],
      } as unknown as ShowProgress;

      showServiceMock.getShowWatchedIndex = vi.fn(() => -1);
      showServiceMock.markEpisodeSeen = vi.fn(() => {
        detailProgress.completed++;
        return true;
      });
      showServiceMock.getShowProgress = vi.fn(() => detailProgress);
      episodeServiceMock.getEpisodeFromEpisodeFull = vi.fn((nextEpisode: Episode) => ({
        ids: nextEpisode.ids,
        number: nextEpisode.number,
        season: nextEpisode.season,
        title: nextEpisode.title,
      }));
      episodeServiceMock.fetchEpisode = vi.fn(() =>
        Promise.resolve({ ids: { trakt: 21 }, season: 1, number: 2, title: 'Ep 2' } as never),
      );
      tmdbServiceMock.getTmdbEpisode = vi.fn(() => ({ season_number: 1, episode_number: 2 }));

      const result = await service.addEpisode(firstEpisode, show);

      expect(showServiceMock.markEpisodeSeen).toHaveBeenCalledWith(show, firstEpisode);
      expect(listServiceMock.removeFromWatchlistOptimistically).not.toHaveBeenCalled();
      expect(syncServiceMock.syncNew).toHaveBeenCalled();
      expect(result).toBe(true);
    });

    it('falls back to the API + sync when no local progress exists yet', async () => {
      showServiceMock.getShowWatchedIndex = vi.fn(() => -1);
      showServiceMock.markEpisodeSeen = vi.fn(() => false);
      showServiceMock.getShowProgress = vi.fn(() => undefined);

      await service.addEpisode(firstEpisode, show);

      expect(showServiceMock.markEpisodeSeen).toHaveBeenCalledWith(show, firstEpisode);
      expect(syncServiceMock.syncNew).toHaveBeenCalled();
    });

    it('shows the "Adding new show..." toast only once, for the first watched episode', async () => {
      const detailProgress = {
        aired: 10,
        completed: 0,
        last_watched_at: null,
        next_episode: { ids: { trakt: 20 }, season: 1, number: 1, title: 'Ep 1' },
        reset_at: null,
        seasons: [
          {
            number: 1,
            aired: 10,
            completed: 0,
            episodes: [{ number: 1, completed: false, last_watched_at: null }],
          },
        ],
      } as unknown as ShowProgress;

      showServiceMock.getShowWatchedIndex = vi.fn(() => -1);
      showServiceMock.markEpisodeSeen = vi.fn(() => {
        detailProgress.completed++;
        return true;
      });
      showServiceMock.getShowProgress = vi.fn(() => detailProgress);
      episodeServiceMock.getEpisodeFromEpisodeFull = vi.fn((nextEpisode: Episode) => ({
        ids: nextEpisode.ids,
        number: nextEpisode.number,
        season: nextEpisode.season,
        title: nextEpisode.title,
      }));
      episodeServiceMock.fetchEpisode = vi.fn(() =>
        Promise.resolve({ ids: { trakt: 21 }, season: 1, number: 2, title: 'Ep 2' } as never),
      );
      tmdbServiceMock.getTmdbEpisode = vi.fn(() => ({ season_number: 1, episode_number: 2 }));

      await service.addEpisode(firstEpisode, show);
      expect(snackBarMock.open).toHaveBeenCalledTimes(1);
      expect(snackBarMock.open).toHaveBeenCalledWith('Adding new show...');
      expect(syncServiceMock.syncNew).toHaveBeenCalledTimes(1);

      const secondEpisode = { ids: { trakt: 11 }, season: 1, number: 2 } as unknown as Episode;
      await service.addEpisode(secondEpisode, show);

      expect(detailProgress.completed).toBe(2);
      expect(snackBarMock.open).toHaveBeenCalledTimes(1);
      expect(syncServiceMock.syncNew).toHaveBeenCalledTimes(2);
    });
  });

  describe('watchlist actions', () => {
    it('should add to watchlist and sync related data', async () => {
      await service.addToWatchlist(show);

      expect(listServiceMock.addToWatchlistOptimistically).toHaveBeenCalledWith(show);
      expect(listServiceMock.addToWatchlist).toHaveBeenCalledWith(show);
      expect(listServiceMock.syncWatchlist).toHaveBeenCalled();
      expect(tmdbServiceMock.ensureTmdbShow).toHaveBeenCalledWith(show);
      expect(syncServiceMock.syncShowTranslation).toHaveBeenCalledWith(7, 'en-US');
      expect(syncServiceMock.syncEpisode).toHaveBeenCalledWith(7, 1, 1, 'en-US', { tier: 1 });
    });

    it('should remove from watchlist and clear local data', async () => {
      await service.removeFromWatchlist(show);

      expect(listServiceMock.removeFromWatchlistOptimistically).toHaveBeenCalledWith(show);
      expect(listServiceMock.removeFromWatchlist).toHaveBeenCalledWith(show);
      expect(tmdbServiceMock.removeShow).toHaveBeenCalledWith(77);
      expect(translationServiceMock.removeShowTranslation).toHaveBeenCalledWith(7);
      expect(episodeServiceMock.removeShowsEpisodes).toHaveBeenCalledWith(show);
      expect(translationServiceMock.removeShowsEpisodesTranslation).toHaveBeenCalledWith(show);
      expect(listServiceMock.syncWatchlist).toHaveBeenCalled();
    });

    it('should report not found and skip sync when adding to watchlist fails with missing shows', async () => {
      listServiceMock.addToWatchlist.mockReturnValueOnce(of({ not_found: { shows: [show] } }));

      await service.addToWatchlist(show);

      expect(listServiceMock.syncWatchlist).not.toHaveBeenCalled();
      expect(syncServiceMock.syncShowTranslation).not.toHaveBeenCalled();
      expect(snackBarMock.open).toHaveBeenCalledWith('Show(s) not found', 'Reload', {
        duration: 6000,
      });
    });

    it('should report not found and skip local cleanup when removing from watchlist fails', async () => {
      listServiceMock.removeFromWatchlist.mockReturnValueOnce(of({ not_found: { shows: [show] } }));

      await service.removeFromWatchlist(show);

      expect(tmdbServiceMock.removeShow).not.toHaveBeenCalled();
      expect(translationServiceMock.removeShowTranslation).not.toHaveBeenCalled();
      expect(listServiceMock.syncWatchlist).not.toHaveBeenCalled();
      expect(snackBarMock.open).toHaveBeenCalledWith('Show(s) not found', 'Reload', {
        duration: 6000,
      });
    });
  });

  describe('removeList', () => {
    it('should skip when confirm is rejected', async () => {
      dialogServiceMock.confirm.mockResolvedValue(false);

      await service.removeList('my-list');

      expect(dialogServiceMock.confirm).toHaveBeenCalled();
      expect(listServiceMock.removeList).not.toHaveBeenCalled();
    });

    it('should remove list and resync lists when confirmed', async () => {
      await service.removeList('my-list');

      expect(listServiceMock.removeList).toHaveBeenCalled();
      expect(listServiceMock.syncLists).toHaveBeenCalled();
    });

    it('should report error when list removal request fails', async () => {
      listServiceMock.removeList.mockReturnValueOnce(throwError(() => new Error('remove failed')));

      await service.removeList('my-list');

      expect(snackBarMock.open).toHaveBeenCalledWith('remove failed', 'Reload', {
        duration: 6000,
      });
    });
  });

  describe('season actions', () => {
    it('should skip addSeason when confirm is rejected', async () => {
      dialogServiceMock.confirm.mockResolvedValue(false);

      await service.addSeason(1, show, { showConfirm: true });

      expect(dialogServiceMock.confirm).toHaveBeenCalled();
      expect(seasonServiceMock.addSeason).not.toHaveBeenCalled();
    });

    it('should report missing season when lookup by number returns undefined', async () => {
      seasonServiceMock.getSeasonFromNumber.mockResolvedValueOnce(undefined);

      await service.addSeason(999, show, { showConfirm: false });

      expect(seasonServiceMock.addSeason).not.toHaveBeenCalled();
      expect(snackBarMock.open).toHaveBeenCalledWith('Season does not exist', 'Reload', {
        duration: 6000,
      });
    });

    it('should add season from number and sync', async () => {
      await service.addSeason(1, show, { showConfirm: false });

      expect(seasonServiceMock.getSeasonFromNumber).toHaveBeenCalledWith(1, show);
      expect(seasonServiceMock.addSeason).toHaveBeenCalledWith(season);
      expect(syncServiceMock.syncNew).toHaveBeenCalled();
    });

    it('should skip removeSeason when confirm is rejected', async () => {
      dialogServiceMock.confirm.mockResolvedValue(false);

      await service.removeSeason(season, show, { showConfirm: true });

      expect(dialogServiceMock.confirm).toHaveBeenCalled();
      expect(seasonServiceMock.removeSeason).not.toHaveBeenCalled();
    });

    it('should remove season and sync when confirmed', async () => {
      await service.removeSeason(season, show, { showConfirm: false });

      expect(seasonServiceMock.removeSeason).toHaveBeenCalledWith(season);
      expect(syncServiceMock.syncNew).toHaveBeenCalled();
    });
  });

  describe('hidden show actions', () => {
    it('should add hidden show optimistically and call API', async () => {
      await service.addShowHidden(show);

      expect(showServiceMock.updateShowsHidden).toHaveBeenCalled();
      expect(showServiceMock.addShowHidden).toHaveBeenCalledWith(show);
    });

    it('should remove hidden show optimistically and call API', async () => {
      showServiceMock.showsHidden.set([
        {
          show: {
            ids: {
              trakt: 7,
            },
          },
        },
      ]);

      await service.removeShowHidden(show);

      expect(showServiceMock.updateShowsHidden).toHaveBeenCalledWith([]);
      expect(showServiceMock.removeShowHidden).toHaveBeenCalledWith(show);
    });
  });

  describe('refreshShow', () => {
    it('should refresh show data and open success snackbar', async () => {
      await service.refreshShow(show);

      expect(snackBarMock.open).toHaveBeenCalledWith('Show refreshed', undefined, {
        duration: 2000,
      });

      expect(showServiceMock.syncShowProgress).toHaveBeenCalledWith(7, { force: true });
      expect(tmdbServiceMock.refreshTmdbShow).toHaveBeenCalledWith(show);
      expect(syncServiceMock.syncShowTranslation).toHaveBeenCalledWith(7, 'en-US', { force: true });
    });

    it('should handle refresh errors without throwing', async () => {
      showServiceMock.syncShowProgress.mockRejectedValueOnce(new Error('nope'));

      await service.refreshShow(show);
    });
  });
});
