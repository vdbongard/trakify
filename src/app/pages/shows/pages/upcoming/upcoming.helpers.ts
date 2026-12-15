import { formatDate } from '@angular/common';
import { dedupeByKey } from '@helper/dedupeByKey';
import { isDefaultLanguage } from '@helper/translation';
import { queryKeys } from '@shared/query-keys';
import type { EpisodeAiring } from '@type/Trakt';

export const UPCOMING_DAYS = 33;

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
