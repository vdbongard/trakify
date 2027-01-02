import { formatDate } from '@angular/common';
import type { InfiniteData, QueryClient } from '@tanstack/angular-query';
import { isSameDay, isSameYear, subDays } from 'date-fns';
import { dedupeByKey } from '@core/utils/dedupe-by-key';
import { getShowSlug } from '@core/data/shows/get-show-slug';
import { playKey } from '@core/data/episodes/history.helpers';
import { queryKeys } from '@core/query/query-keys';
import type { HistoryPlay, Show } from '@type/trakt/show';
import { episodeUrlTarget } from '../../helpers/episode-url';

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

export function cachedHistoryFirstPage(queryClient: QueryClient): HistoryPlay[] {
  const firstPage = queryClient.getQueryData<InfiniteData<HistoryPlay[], number>>(
    queryKeys.history(),
  )?.pages[0];
  return Array.isArray(firstPage) ? firstPage : [];
}

interface HistoryDayGroup {
  label: string;
  plays: HistoryPlay[];
}
