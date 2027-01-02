import { formatDate } from '@angular/common';
import type { InfiniteData, QueryClient } from '@tanstack/angular-query';
import { isSameDay, isSameYear, subDays } from 'date-fns';
import { dedupeByKey } from '@core/utils/dedupe-by-key';
import { episodeUrlTarget } from '@core/routing/episode-url';
import { getShowSlug } from '@core/data/shows/get-show-slug';
import { toEpisodeId } from '@core/data/shows/to-show-id';
import { queryKeys } from '@core/query/query-keys';
import type { HistoryPlay, Show } from '@type/trakt/show';

export function historyDayLabel(watchedAt: string, now: Date = new Date()): string {
  const date = new Date(watchedAt);

  if (isSameDay(date, now)) return 'Today';
  if (isSameDay(date, subDays(now, 1))) return 'Yesterday';

  return formatDate(date, isSameYear(date, now) ? 'EEEE d MMM' : 'EEEE d MMM yyyy', 'en-US');
}

export function groupHistoryByDay(plays: HistoryPlay[], now: Date = new Date()): HistoryDayGroup[] {
  return plays.reduce<HistoryDayGroup[]>((groups, play) => {
    const label = historyDayLabel(play.watched_at, now);
    const lastGroup = groups.at(-1);

    if (lastGroup?.label === label) lastGroup.plays.push(play);
    else groups.push({ label, plays: [play] });

    return groups;
  }, []);
}

export function playForEpisodeUrl(plays: HistoryPlay[], url: string): HistoryPlay | undefined {
  const target = episodeUrlTarget(url);
  if (!target) return undefined;

  return plays.find(
    (play) =>
      getShowSlug(play.show) === target.showSlug &&
      play.episode.season === target.season &&
      play.episode.number === target.number,
  );
}

export function playKey(play: HistoryPlay): string {
  return toEpisodeId(play.show.ids.trakt, play.episode.season, play.episode.number);
}

export function uniqueShowsWithTmdb(plays: HistoryPlay[]): Show[] {
  return dedupeByKey(
    plays.map((play) => play.show).filter((show) => show.ids.tmdb != null),
    (show) => show.ids.trakt,
  );
}

export function uniqueEpisodePlays(plays: HistoryPlay[]): HistoryPlay[] {
  return dedupeByKey(
    plays.filter((play) => play.show.ids.tmdb != null),
    (play) => playKey(play),
  );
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

interface HistoryDayGroup {
  label: string;
  plays: HistoryPlay[];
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
