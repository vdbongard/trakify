import { inject, Injectable } from '@angular/core';
import { ConfigService } from '@services/config.service';
import { SyncService } from '@services/sync.service';
import { SYNTHETIC_EPISODE_TRAKT_ID } from '@constants';
import type { Episode } from '@type/trakt/episode';
import type { Show } from '@type/trakt/show';
import { ListService } from '../../../pages/lists/data/list.service';
import { EpisodeService } from '../../../pages/shows/data/episode.service';
import { ShowService } from '../../../pages/shows/data/show.service';
import { ShowProgressCacheService } from '../../../pages/shows/data/show-progress-cache.service';
import { TmdbService } from '../../../pages/shows/data/tmdb.service';
import type { AddEpisodeOptimisticResult, EpisodeCoordinates } from '@services/execute.types';

@Injectable({
  providedIn: 'root',
})
export class EpisodeOptimisticService {
  private readonly tmdbService = inject(TmdbService);
  private readonly showService = inject(ShowService);
  private readonly showProgressCache = inject(ShowProgressCacheService);
  private readonly configService = inject(ConfigService);
  private readonly listService = inject(ListService);
  private readonly episodeService = inject(EpisodeService);
  private readonly syncService = inject(SyncService);

  async addEpisodeOptimistically(
    episode: Episode,
    show: Show,
    options: { batch?: boolean } = {},
  ): Promise<AddEpisodeOptimisticResult | undefined> {
    const showWatched = this.isWatchedAndPromoteToFront(show);
    const preMarkProgress = this.showProgressCache.getShowProgress(show);
    const showIsNew = !showWatched && preMarkProgress?.completed === 0;
    const advanceNeeded = this.showProgressCache.markEpisodeSeen(show, episode);
    const showProgress = this.showProgressCache.getShowProgress(show);

    if (!showProgress) {
      return { withSync: true, showNewShowSnackBar: !showWatched };
    }

    const nextEpisodeNumbers =
      advanceNeeded && show.ids.tmdb != null
        ? await this.resolveNextEpisodeNumbers(episode, show)
        : undefined;

    if (showWatched) {
      this.listService.removeFromWatchlistOptimistically(show);
    }

    const lookahead = this.startNextEpisodeLookahead(show, nextEpisodeNumbers, options.batch);
    if (lookahead) {
      await lookahead;
    }

    return showWatched ? undefined : { withSync: true, showNewShowSnackBar: showIsNew };
  }

  removeEpisodeOptimistically(episode: Episode, show: Show): void {
    this.showProgressCache.unmarkEpisodeSeen(show, episode);
  }

  private isWatchedAndPromoteToFront(show: Show): boolean {
    const showWatchedIndex = this.showService.getShowWatchedIndex(show);
    if (showWatchedIndex > 0) {
      this.showService.moveShowWatchedToFront(showWatchedIndex);
    }
    return showWatchedIndex !== -1;
  }

  private startNextEpisodeLookahead(
    show: Show,
    nextEpisodeNumbers: EpisodeCoordinates | undefined,
    batch: boolean | undefined,
  ): Promise<PromiseSettledResult<void>[]> | undefined {
    if (!nextEpisodeNumbers) return undefined;
    const lookahead = this.prefetchNextEpisode(show, nextEpisodeNumbers);
    return batch ? undefined : lookahead;
  }

  private async resolveNextEpisodeNumbers(
    episode: Episode,
    show: Show,
  ): Promise<EpisodeCoordinates | undefined> {
    const nextEpisodeTmdb = this.tmdbService.getTmdbEpisode(
      show,
      episode.season,
      episode.number + 1,
    );

    if (nextEpisodeTmdb) {
      return {
        season: nextEpisodeTmdb.season_number,
        number: nextEpisodeTmdb.episode_number,
      };
    }

    const tmdbShow = await this.tmdbService.ensureTmdbShow(show).catch(() => null);
    if (!tmdbShow) return undefined;

    const nextSeasonTmdb = tmdbShow.seasons.find(
      (season) => season.season_number === episode.season + 1,
    );
    if (!nextSeasonTmdb?.episode_count) {
      this.showProgressCache.clearNextEpisode(show);
      return undefined;
    }

    this.showProgressCache.setNextEpisode(show, {
      ids: { trakt: SYNTHETIC_EPISODE_TRAKT_ID },
      number: 1,
      season: nextSeasonTmdb.season_number,
      title: null,
    });
    return { season: nextSeasonTmdb.season_number, number: 1 };
  }

  private prefetchNextEpisode(
    show: Show,
    targetNext: EpisodeCoordinates,
  ): Promise<PromiseSettledResult<void>[]> {
    const tasks: Promise<void>[] = [
      this.episodeService
        .fetchEpisode(show, targetNext.season, targetNext.number)
        .then((fetchedEpisode) => {
          const nextEpisodeCompact = this.episodeService.getEpisodeFromEpisodeFull(fetchedEpisode);
          const currentNext = this.showProgressCache.getShowProgress(show)?.next_episode;
          const isAhead =
            currentNext != null &&
            (currentNext.season > targetNext.season ||
              (currentNext.season === targetNext.season && currentNext.number > targetNext.number));
          if (!isAhead) {
            this.showProgressCache.setNextEpisode(show, nextEpisodeCompact);
          }
        }),
      this.syncService.syncEpisode(
        show.ids.trakt,
        targetNext.season,
        targetNext.number,
        this.configService.config.signal().language,
      ),
      ...(show.ids.tmdb
        ? [
            this.tmdbService
              .ensureTmdbSeason(show.ids.tmdb, targetNext.season)
              .then(() => undefined),
          ]
        : []),
    ];

    return Promise.allSettled(tasks);
  }
}
