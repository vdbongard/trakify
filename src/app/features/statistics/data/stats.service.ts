import { computed, inject, Injectable, Signal } from '@angular/core';
import { ShowService } from '@core/data/shows/show.service';
import { ShowProgressCacheService } from '@core/data/show-progress/show-progress-cache.service';
import { sum } from '@core/utils/sum';
import type { ProgressEntry } from '@type/ShowProgress';
import type { EpisodeStats, ShowStats } from '@type/Stats';
import type { ShowProgressCompact } from '@type/trakt/progress';
import type { ShowHidden } from '@type/trakt/show';

@Injectable({
  providedIn: 'root',
})
export class StatsService {
  private readonly showService = inject(ShowService);
  private readonly showProgressCache = inject(ShowProgressCacheService);

  getEpisodeStats(): Signal<EpisodeStats> {
    return computed(() => {
      const showsProgress = this.showProgressCache.showsProgressOverview();
      const showsHidden = this.showService.showsHidden();

      const allShowsProgress = Object.values(showsProgress).filter(
        (v): v is ShowProgressCompact => !!v,
      );
      const showsNotHiddenProgress = this.getShowsNotHiddenProgress(showsProgress, showsHidden);

      const showsEpisodesCounts = allShowsProgress.map((progress) => progress.aired);
      const showsNotHiddenEpisodesCounts = showsNotHiddenProgress.map((progress) => progress.aired);
      const showsWatchedEpisodesCounts = allShowsProgress.map((progress) => progress.completed);
      const showsWatchedNotHiddenEpisodesCounts = showsNotHiddenProgress.map(
        (progress) => progress.completed,
      );

      const episodeStats: EpisodeStats = {
        episodesCount: sum(showsEpisodesCounts),
        watchedEpisodesCount: sum(showsWatchedEpisodesCounts),
        notHiddenEpisodesCount: sum(showsNotHiddenEpisodesCounts),
        notHiddenWatchedEpisodesCount: sum(showsWatchedNotHiddenEpisodesCounts),
      };

      return episodeStats;
    });
  }

  getShowStats(): Signal<ShowStats> {
    return computed(() => {
      const showsWatched = this.showService.showsWatched();
      const showsHidden = this.showService.showsHidden();

      const showsCount = showsWatched?.length ?? 0;
      const showsHiddenCount = showsHidden?.length ?? 0;

      return {
        showsCount,
        showsHiddenCount,
      } satisfies ShowStats;
    });
  }

  getShowsNotHiddenProgress(
    showsProgress: Record<string, ProgressEntry | undefined>,
    showsHidden: ShowHidden[],
  ): ProgressEntry[] {
    const showsHiddenIds = showsHidden?.map((showHidden) => showHidden.show.ids.trakt) ?? [];
    const showsNotHiddenProgressEntries = Object.entries(showsProgress).filter(
      ([showProgressId]) => !showsHiddenIds.includes(parseInt(showProgressId)),
    );
    return showsNotHiddenProgressEntries
      .map((entry) => entry[1])
      .filter((v): v is ProgressEntry => !!v);
  }
}
