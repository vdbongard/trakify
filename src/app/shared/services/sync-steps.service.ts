import { inject, Injectable } from '@angular/core';
import { notifyManager, QueryClient } from '@tanstack/angular-query';
import { ConfigService } from '@services/config.service';
import { isDefaultLanguage } from '@helper/translation';
import { queryKeys } from '@shared/query-keys';
import type {
  StageCommit,
  StageSyncOptions,
  SyncEpisodeOptions,
  SyncOptions,
  SyncTarget,
} from '@type/Sync';
import type { LastActivity } from '@type/trakt/user';
import type { WatchlistItem } from '@type/TraktList';
import { ListService } from '../../pages/lists/data/list.service';
import { EpisodeService } from '../../pages/shows/data/episode.service';
import { ShowService } from '../../pages/shows/data/show.service';
import { ShowProgressCacheService } from '../../pages/shows/data/show-progress-cache.service';
import { TmdbService } from '../../pages/shows/data/tmdb.service';
import { TranslationService } from '../../pages/shows/data/translation.service';
import {
  computeActiveSyncTargets,
  diffLastActivity,
  runIsolated,
  type SyncActivityDiff,
} from './sync.helpers';

@Injectable({
  providedIn: 'root',
})
export class SyncStepsService {
  private readonly tmdbService = inject(TmdbService);
  private readonly showService = inject(ShowService);
  private readonly showProgressCache = inject(ShowProgressCacheService);
  private readonly configService = inject(ConfigService);
  private readonly listService = inject(ListService);
  private readonly episodeService = inject(EpisodeService);
  private readonly translationService = inject(TranslationService);
  private readonly queryClient = inject(QueryClient);

  planBulkSync(
    syncAll: boolean,
    lastActivity: LastActivity | undefined,
    localLastActivity: LastActivity | undefined,
    stageBulk: StageCommit,
  ): { tasks: Promise<void | number>[]; diff: SyncActivityDiff } {
    const tasks: Promise<void | number>[] = [];
    let diff: SyncActivityDiff = {
      showsWatched: false,
      showsHidden: false,
      watchlist: false,
      lists: syncAll,
    };

    if (syncAll) {
      tasks.push(
        this.showService.syncShowsWatched({ stage: stageBulk }).then(() => undefined),
        this.showService.syncShowsHidden({ stage: stageBulk }).then(() => undefined),
        this.listService.syncWatchlist({ stage: stageBulk }),
        this.listService.syncLists({ stage: stageBulk }),
      );
      return { tasks, diff };
    }

    if (lastActivity && localLastActivity) {
      diff = diffLastActivity(lastActivity, localLastActivity);
      if (diff.showsWatched) {
        tasks.push(this.showService.syncShowsWatched({ stage: stageBulk }).then(() => undefined));
      }
      if (diff.showsHidden) {
        tasks.push(this.showService.syncShowsHidden({ stage: stageBulk }).then(() => undefined));
      }
      if (diff.watchlist) {
        tasks.push(this.listService.syncWatchlist({ stage: stageBulk }));
      }
      if (diff.lists) {
        tasks.push(this.listService.syncLists({ stage: stageBulk }));
      }
      tasks.push(...this.syncEmpty(diff, stageBulk));
    }

    return { tasks, diff };
  }

  syncEmpty(
    exclude: {
      showsWatched?: boolean;
      showsHidden?: boolean;
      watchlist?: boolean;
      lists?: boolean;
    } = {},
    stage?: StageCommit,
  ): Promise<void>[] {
    const tasks: Promise<void>[] = [];
    const stageOptions = stage ? { stage } : undefined;
    if (!exclude.showsWatched && !this.showService.hasShowsWatchedCache()) {
      tasks.push(this.showService.syncShowsWatched(stageOptions).then(() => undefined));
    }
    if (!exclude.showsHidden && !this.showService.hasShowsHiddenCache()) {
      tasks.push(this.showService.syncShowsHidden(stageOptions).then(() => undefined));
    }
    if (!exclude.watchlist && !this.listService.hasCachedWatchlist()) {
      tasks.push(this.listService.syncWatchlist(stageOptions));
    }
    if (!exclude.lists && !this.listService.hasCachedLists()) {
      tasks.push(this.listService.syncLists(stageOptions));
    }
    return tasks;
  }

  resetSubjects(): void {
    notifyManager.batch(() => {
      this.showService.clearCache();
      this.translationService.clearCache();
      this.episodeService.clearCache();
      this.tmdbService.clearCache();
      this.listService.clearCache();
      this.queryClient.removeQueries({ queryKey: queryKeys.lastActivity() });
      this.queryClient.removeQueries({ queryKey: queryKeys.stats() });
      this.queryClient.removeQueries({ queryKey: queryKeys.history() });
    });
  }

  removeUnused(): Promise<void> {
    const shows = this.showService.shows();
    const showsTraktIds = shows.map((show) => show.ids.trakt);
    const watchlistTraktIds = this.listService.watchlist().map((item) => item.show.ids.trakt);

    notifyManager.batch(() => {
      this.translationService.removeOrphanedTranslations(showsTraktIds);
      this.episodeService.removeOrphanedEpisodes(showsTraktIds, watchlistTraktIds);
      this.showProgressCache.removeOrphanedProgress(showsTraktIds);
    });
    return Promise.resolve();
  }

  async syncShowsProgress(options?: StageSyncOptions): Promise<void> {
    await this.showProgressCache.syncShowsProgress(options);
  }

  async syncShowsTranslations(options?: SyncOptions): Promise<number> {
    const language = this.configService.config.signal().language;
    this.translationService.evictOutdatedTranslations(language);
    if (isDefaultLanguage(language)) return 0;
    const shows = this.showService.shows();
    return runIsolated(
      shows.map((show) => this.syncShowTranslation(show.ids.trakt, language, options)),
    );
  }

  syncShowTranslation(showId: number, language: string, options?: SyncOptions): Promise<void> {
    return !isDefaultLanguage(language)
      ? this.translationService
          .ensureShowTranslation(showId, { language, force: options?.force })
          .then(() => undefined)
      : Promise.resolve();
  }

  async syncListItems(options?: SyncOptions): Promise<number> {
    const lists = this.listService.lists();
    return runIsolated(
      lists.map((list) =>
        this.listService.syncListItems(list.ids.trakt, { force: options?.force }),
      ),
    );
  }

  async syncShowsNextEpisodes(options?: SyncOptions): Promise<number> {
    const language = this.configService.config.signal().language;
    const nextEpisodes = this.buildNextEpisodeTranslationTasks(language, options);
    const watchlistEpisodes = this.listService
      .watchlist()
      .map((watchlistItem) => this.syncWatchlistEpisode(watchlistItem.show, language, options));

    const [nextEpisodesFailed, watchlistEpisodesFailed] = await Promise.all([
      runIsolated(nextEpisodes),
      runIsolated(watchlistEpisodes),
    ]);
    return nextEpisodesFailed + watchlistEpisodesFailed;
  }

  syncWatchlistEpisode(
    show: WatchlistItem['show'],
    language: string,
    options?: SyncOptions,
  ): Promise<void> {
    if (show.aired_episodes === 0) return Promise.resolve();
    return this.syncEpisode(show.ids.trakt, 1, 1, language, { ...options, tier: 1 });
  }

  async syncEpisode(
    showIdTrakt: number,
    seasonNumber: number,
    episodeNumber: number,
    language: string,
    options?: SyncEpisodeOptions,
  ): Promise<void> {
    const show = this.showService.shows().find((item) => item.ids.trakt === showIdTrakt);
    const tasks: Promise<void>[] = [
      this.episodeService.syncEpisode(showIdTrakt, seasonNumber, episodeNumber, {
        force: options?.force,
        ...(options?.tier !== undefined ? { tier: options.tier } : {}),
      }),
    ];

    if (show?.ids.tmdb) {
      tasks.push(
        this.tmdbService.syncTmdbEpisode(show.ids.tmdb, seasonNumber, episodeNumber, {
          force: options?.force,
        }),
      );
    }

    if (!isDefaultLanguage(language)) {
      tasks.push(
        this.translationService
          .ensureEpisodeTranslation(showIdTrakt, seasonNumber, episodeNumber, {
            language,
            force: options?.force,
          })
          .then(() => undefined),
      );
    }

    await Promise.all(tasks);
  }

  computeActiveTargets(
    syncAll: boolean,
    hasLastActivity: boolean,
    diff: SyncActivityDiff,
  ): Set<SyncTarget> {
    return computeActiveSyncTargets({
      syncAll,
      hasLastActivity,
      diff,
      hasShowsWatchedCache: this.showService.hasShowsWatchedCache(),
      hasShowsHiddenCache: this.showService.hasShowsHiddenCache(),
      hasShowsWatchedEntries: this.showService.showsWatched().length > 0,
      hasCachedWatchlist: this.listService.hasCachedWatchlist(),
      hasCachedLists: this.listService.hasCachedLists(),
    });
  }

  reconcileEpisodesAfterSync(): void {
    this.episodeService.addMissingShowProgress();
  }

  private buildNextEpisodeTranslationTasks(
    language: string,
    options?: SyncOptions,
  ): Promise<void>[] {
    if (isDefaultLanguage(language)) return [];
    const entries = Object.entries(this.showProgressCache.showsProgressOverview());
    const tasks: Promise<void>[] = [];
    for (const [traktShowId, showProgress] of entries) {
      const nextEpisode = showProgress?.next_episode;
      if (!nextEpisode) continue;
      const showId = parseInt(traktShowId);
      const { season, number } = nextEpisode;
      this.translationService.evictStaleEpisodeTranslations(showId, season, number, language);
      tasks.push(
        this.translationService
          .ensureEpisodeTranslation(showId, season, number, { language, force: options?.force })
          .then(() => undefined),
      );
    }
    return tasks;
  }
}
