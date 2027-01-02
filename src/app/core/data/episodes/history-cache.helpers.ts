import type { InfiniteData, QueryClient } from '@tanstack/angular-query';
import { toEpisodeId } from '@core/data/shows/to-show-id';
import { queryKeys } from '@core/query/query-keys';
import type { HistoryPlay } from '@type/trakt/show';

export function playKey(play: HistoryPlay): string {
  return toEpisodeId(play.show.ids.trakt, play.episode.season, play.episode.number);
}

export function invalidateHistoryQuery(queryClient: QueryClient): void {
  queryClient.setQueryData<InfiniteData<HistoryPlay[], number>>(queryKeys.history(), (existing) =>
    existing && existing.pages.length > 1
      ? {
          pages: existing.pages.slice(0, 1),
          pageParams: existing.pageParams.slice(0, 1),
        }
      : existing,
  );
  void queryClient.invalidateQueries({ queryKey: queryKeys.history() });
}

export function cachedHistoryFirstPage(queryClient: QueryClient): HistoryPlay[] {
  const firstPage = queryClient.getQueryData<InfiniteData<HistoryPlay[], number>>(
    queryKeys.history(),
  )?.pages[0];
  return Array.isArray(firstPage) ? firstPage : [];
}

export function cachedHistoryEpisodeIds(queryClient: QueryClient): Set<string> {
  return new Set(
    cachedHistoryPlays(queryClient)
      .filter(isHistoryPlayWithEpisode)
      .map((play) => playKey(play)),
  );
}

export function cachedHistoryShowIds(queryClient: QueryClient): Set<number> {
  const showIds = new Set<number>();
  for (const play of cachedHistoryPlays(queryClient)) {
    const showId = play?.show?.ids?.trakt;
    if (typeof showId === 'number') {
      showIds.add(showId);
    }
  }
  return showIds;
}

function cachedHistoryPlays(queryClient: QueryClient): HistoryPlay[] {
  const pages = queryClient.getQueryData<InfiniteData<HistoryPlay[], number>>(
    queryKeys.history(),
  )?.pages;
  return Array.isArray(pages) ? pages.flat() : [];
}

function isHistoryPlayWithEpisode(play: HistoryPlay | undefined): play is HistoryPlay {
  return (
    typeof play?.show?.ids?.trakt === 'number' &&
    typeof play?.episode?.season === 'number' &&
    typeof play?.episode?.number === 'number'
  );
}
