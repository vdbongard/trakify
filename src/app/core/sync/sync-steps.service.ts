import { inject, Injectable } from '@angular/core';
import { notifyManager, QueryClient } from '@tanstack/angular-query';
import { ConfigService } from '@core/config/config.service';
import { isDefaultLanguage } from '@core/data/translations/translation.helpers';
import { queryKeys } from '@core/query/query-keys';
import type {
  StageCommit,
  StageSyncOptions,
  SyncEpisodeOptions,
  SyncOptions,
  SyncTarget,
} from '@type/Sync';
import type { LastActivity } from '@type/trakt/user';
import type { WatchlistItem } from '@type/TraktList';
import { ListService } from '@core/data/lists/list.service';
import { EpisodeService } from '@core/data/episodes/episode.service';
import { ShowService } from '@core/data/shows/show.service';
import { ShowProgressCacheService } from '@core/data/show-progress/show-progress-cache.service';
import { TmdbService } from '@core/data/tmdb/tmdb.service';
import { TranslationService } from '@core/data/translations/translation.service';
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
    const entries = this.bulkSyncEntries({ stage: stageBulk });
    if (syncAll) {
      return {
        tasks: entries.map((entry) => entry.run()),
        diff: { showsWatched: false, showsHidden: false, watchlist: false, lists: true },
      };
    }

    const diff: SyncActivityDiff =
      lastActivity && localLastActivity
        ? diffLastActivity(lastActivity, localLastActivity)
        : { showsWatched: false, showsHidden: false, watchlist: false, lists: false };
    const tasks =
      lastActivity && localLastActivity
        ? entries
            .filter((entry) => diff[entry.key] || !entry.hasCache())
            .map((entry) => entry.run())
        : [];
    return { tasks, diff };
  }

  syncEmpty(exclude: Partial<SyncActivityDiff> = {}, stage?: StageCommit): Promise<void>[] {
    const entries = this.bulkSyncEntries(stage ? { stage } : undefined);
    return entries
      .filter((entry) => !exclude[entry.key] && !entry.hasCache())
      .map((entry) => entry.run());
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

  private bulkSyncEntries(stageOptions?: StageSyncOptions): {
    key: keyof SyncActivityDiff;
    hasCache: () => boolean;
    run: () => Promise<void>;
  }[] {
    return [
      {
        key: 'showsWatched',
        hasCache: (): boolean => this.showService.hasShowsWatchedCache(),
        run: (): Promise<void> =>
          this.showService.syncShowsWatched(stageOptions).then(() => undefined),
      },
      {
        key: 'showsHidden',
        hasCache: (): boolean => this.showService.hasShowsHiddenCache(),
        run: (): Promise<void> =>
          this.showService.syncShowsHidden(stageOptions).then(() => undefined),
      },
      {
        key: 'watchlist',
        hasCache: (): boolean => this.listService.hasCachedWatchlist(),
        run: (): Promise<void> => this.listService.syncWatchlist(stageOptions),
      },
      {
        key: 'lists',
        hasCache: (): boolean => this.listService.hasCachedLists(),
        run: (): Promise<void> => this.listService.syncLists(stageOptions),
      },
    ];
  }
}
