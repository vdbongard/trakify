import type { QueryClient } from '@tanstack/angular-query';
import { hasProgressSummaryChanged } from '@core/data/shows/shows.helpers';
import { queryKeys } from '@core/query/query-keys';
import type { ShowsProgressOverviewMap } from '@type/ShowProgress';
import type { EpisodeFull } from '@type/trakt/episode';
import type { ShowProgress, ShowProgressCompact } from '@type/trakt/progress';
import {
  pruneOrphanedProgressOverview,
  reconcileAiredEpisodeIntoDetail,
} from './show-progress-cache.helpers';

export function getOverviewEntry(
  queryClient: QueryClient,
  showIdTrakt: number,
): ShowProgressCompact | undefined {
  return queryClient.getQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview())?.[
    String(showIdTrakt)
  ];
}

export function setOverviewEntry(
  queryClient: QueryClient,
  showIdTrakt: number,
  entry: ShowProgressCompact,
): void {
  queryClient.setQueryData<ShowsProgressOverviewMap>(
    queryKeys.showsProgressOverview(),
    (current) => ({ ...current, [String(showIdTrakt)]: entry }),
  );
}

export function removeShowProgressFromCache(queryClient: QueryClient, showIdTrakt: number): void {
  const key = String(showIdTrakt);
  const overview = queryClient.getQueryData<ShowsProgressOverviewMap>(
    queryKeys.showsProgressOverview(),
  );
  if (overview && key in overview) {
    console.debug('removing show progress overview:', showIdTrakt, overview[key]);
    const nextOverview: ShowsProgressOverviewMap = { ...overview };
    delete nextOverview[key];
    queryClient.setQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
      nextOverview,
    );
  }

  queryClient.removeQueries({ queryKey: queryKeys.showProgress(showIdTrakt) });
}

export function removeOrphanedProgressFromCache(
  queryClient: QueryClient,
  activeShowIds: Iterable<number>,
): void {
  const activeIds = new Set(activeShowIds);
  const overview = queryClient.getQueryData<ShowsProgressOverviewMap>(
    queryKeys.showsProgressOverview(),
  );
  if (overview) {
    const pruned = pruneOrphanedProgressOverview(overview, activeIds);
    if (pruned) {
      queryClient.setQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview(), pruned);
    }
  }

  queryClient.removeQueries({
    queryKey: queryKeys.showProgresses(),
    predicate: (query) => {
      const showId = query.queryKey[1];
      return typeof showId === 'number' && !activeIds.has(showId);
    },
  });
}

export function invalidateStaleShowProgressDetails(
  queryClient: QueryClient,
  overview: ShowsProgressOverviewMap,
): void {
  const detailQueries = queryClient
    .getQueryCache()
    .findAll({ queryKey: queryKeys.showProgresses() });

  for (const query of detailQueries) {
    const showId = query.queryKey[1];
    if (typeof showId !== 'number') continue;
    const detail = query.state.data as ShowProgress | undefined;
    if (detail && hasProgressSummaryChanged(overview[String(showId)], detail)) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.showProgress(showId) });
    }
  }
}

export function reconcileAiredProgressQueries(
  queryClient: QueryClient,
  showsEpisodes: Record<string, EpisodeFull | undefined>,
): void {
  const detailQueries = queryClient
    .getQueryCache()
    .findAll({ queryKey: queryKeys.showProgresses() });

  for (const query of detailQueries) {
    const showId = query.queryKey[1];
    if (typeof showId !== 'number') continue;
    const showProgress = query.state.data as ShowProgress | undefined;
    if (!showProgress) continue;

    const nextEpisode = Object.entries(showsEpisodes).find(([episodeId]) =>
      episodeId.startsWith(`${showId}-`),
    )?.[1];
    if (!nextEpisode) continue;

    const updatedProgress = reconcileAiredEpisodeIntoDetail(showProgress, nextEpisode);
    if (!updatedProgress) continue;

    queryClient.setQueryData<ShowProgress>(queryKeys.showProgress(showId), updatedProgress);
    const overviewEntry = getOverviewEntry(queryClient, showId);
    if (overviewEntry && updatedProgress.aired > overviewEntry.aired) {
      setOverviewEntry(queryClient, showId, { ...overviewEntry, aired: updatedProgress.aired });
    }
  }
}
