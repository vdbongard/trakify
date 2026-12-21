import { formatDate } from '@angular/common';
import { addDays } from 'date-fns';
import { UPCOMING_DAYS } from '@constants';
import { dedupeByKey } from '@helper/dedupeByKey';
import { isDefaultLanguage, translated } from '@helper/translation';
import { queryKeys } from '@shared/query-keys';
import type { Config } from '@type/Config';
import { UpcomingFilter } from '@type/Enum';
import type { ShowInfo } from '@type/Show';
import type { TmdbShow } from '@type/tmdb/show';
import type { Translation } from '@type/trakt/common';
import type { EpisodeFull } from '@type/trakt/episode';
import type { EpisodeAiring, Show } from '@type/trakt/show';

export function uniqueTranslations(airings: EpisodeAiring[], language: string): EpisodeAiring[] {
  if (isDefaultLanguage(language)) return [];
  return dedupeByKey(airings, (airing) => translationKey(airing, language));
}

export function uniqueTmdbShows(airings: EpisodeAiring[], language: string): EpisodeAiring[] {
  return dedupeByKey(
    airings.filter((airing) => airing.show.ids.tmdb != null),
    (airing) => tmdbKey(airing, language),
  );
}

export function translationKey(airing: EpisodeAiring, language: string): string {
  return JSON.stringify(
    queryKeys.episodeTranslation(
      airing.show.ids.trakt,
      airing.episode.season,
      airing.episode.number,
      language,
    ),
  );
}

export function tmdbKey(airing: EpisodeAiring, language: string): string {
  return JSON.stringify(queryKeys.tmdbShow(airing.show.ids.tmdb, language));
}

export function format(date: Date): string {
  return formatDate(date, 'dd-MM-yyyy', 'en-US');
}

export function formatForTraktApi(date: Date): string {
  return formatDate(date, 'yyyy-MM-dd', 'en-US');
}

export function toUpcomingEpisode(
  episodeAiring: EpisodeAiring,
  episodeTranslation: Translation | undefined,
): EpisodeFull {
  const episode: Partial<EpisodeFull> = translated(episodeAiring.episode, episodeTranslation);
  episode.first_aired = episodeAiring.first_aired;
  return episode as EpisodeFull;
}

export function toUpcomingShowInfo(
  airing: EpisodeAiring,
  showTranslation: Translation | undefined,
  episodeTranslation: Translation | undefined,
  tmdbShow: TmdbShow | null,
): ShowInfo {
  return {
    show: translated(airing.show, showTranslation),
    nextEpisode: toUpcomingEpisode(airing, episodeTranslation),
    tmdbShow,
  };
}

export function isUpcomingSpecialHidden(showInfo: ShowInfo, config: Config): boolean {
  const isSpecial = showInfo.nextEpisode?.season === 0;
  return config.upcomingFilters.some((upcomingFilter) => {
    if (upcomingFilter.name !== UpcomingFilter.SPECIALS || !upcomingFilter.value) return false;
    return upcomingFilter.category === 'hide' ? isSpecial : !isSpecial;
  });
}

export function isUpcomingWatchlistHidden(
  showInfo: ShowInfo,
  config: Config,
  isWatchlistItem: (show: Show) => boolean,
): boolean {
  if (!showInfo.show) return true;
  const inWatchlist = isWatchlistItem(showInfo.show);
  return config.upcomingFilters.some((upcomingFilter) => {
    if (upcomingFilter.name !== UpcomingFilter.WATCHLIST_ITEM || !upcomingFilter.value) {
      return false;
    }
    return upcomingFilter.category === 'hide' ? inWatchlist : !inWatchlist;
  });
}

export function computePageOffsets(pages: readonly ShowInfo[][]): number[] {
  let offset = 0;
  return pages.map((page) => {
    const start = offset;
    offset += page.length;
    return start;
  });
}

export function buildNextButtonText(
  pageLoadCount: number | undefined,
  isFetchingNextPage: boolean,
): string {
  const startDaysToAdd = (pageLoadCount ?? 1) * UPCOMING_DAYS;
  const startDate = format(addDays(new Date(), startDaysToAdd));
  if (isFetchingNextPage) return `Loading... (${startDate})`;

  const endDaysToAdd = startDaysToAdd + UPCOMING_DAYS - 1;
  const endDate = format(addDays(new Date(), endDaysToAdd));
  return `Load more (${startDate} - ${endDate})`;
}
