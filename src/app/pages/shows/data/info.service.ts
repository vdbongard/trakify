import { computed, inject, Injectable, Signal } from '@angular/core';
import { ShowService } from './show.service';
import { ShowProgressCacheService } from './show-progress-cache.service';
import { TmdbService } from './tmdb.service';
import { ConfigService } from '@services/config.service';
import { EpisodeService } from './episode.service';
import { isShowFiltered, sortShows } from '@helper/shows';
import type { ShowInfo } from '@type/Show';
import { ShowProgressService } from './show-progress.service';

@Injectable({
  providedIn: 'root',
})
export class InfoService {
  private readonly showService = inject(ShowService);
  private readonly showProgressCache = inject(ShowProgressCacheService);
  private readonly tmdbService = inject(TmdbService);
  private readonly configService = inject(ConfigService);
  private readonly episodeService = inject(EpisodeService);
  private readonly showProgressService = inject(ShowProgressService);

  getShowsFilteredAndSorted(): Signal<ShowInfo[]> {
    return computed<ShowInfo[]>(() => {
      const episodes = this.episodeService.episodes();
      const showsHidden = this.showService.showsHidden();
      const config = this.configService.config.signal();
      const showsProgress = this.showProgressCache.showsProgressOverview();

      const showInfos = this.showService
        .showsWatchedTranslated()
        .filter((showWatched) => {
          const show = showWatched.show;
          const showProgress = showsProgress[show.ids.trakt];
          return !isShowFiltered(config, show, showProgress, showsHidden);
        })
        .map((showWatched) => {
          const show = showWatched.show;
          const showProgress = showsProgress[show.ids.trakt];

          const showInfo = {
            show,
            showWatched,
            showProgress,
            progressView: this.showProgressService.progress(show)(),
            tmdbSeason: this.tmdbService.toTmdbSeason(show, showProgress),
            nextEpisode: this.episodeService.toNextEpisode(showProgress, episodes, show),
            isFavorite: this.showService.isFavorite(show),
            isHidden: this.showService.isHidden(show),
          };

          return showInfo;
        });

      sortShows(config, showInfos, episodes);

      return showInfos;
    });
  }
}
