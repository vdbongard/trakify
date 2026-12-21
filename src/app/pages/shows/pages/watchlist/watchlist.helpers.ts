import type { ShowInfo } from '@type/Show';
import type { TmdbShow } from '@type/tmdb/show';
import type { EpisodeFull } from '@type/trakt/episode';

export function toFirstEpisodeFromTmdb(
  tmdbShow: TmdbShow | null | undefined,
): EpisodeFull | undefined {
  const nextEpisode = tmdbShow?.next_episode_to_air;
  if (!nextEpisode || nextEpisode.season_number !== 1 || nextEpisode.episode_number !== 1) {
    return undefined;
  }
  return {
    ids: { trakt: 0, tmdb: nextEpisode.id },
    season: nextEpisode.season_number,
    number: nextEpisode.episode_number,
    title: nextEpisode.name,
    first_aired: nextEpisode.air_date,
  };
}

function getFirstAirTimestamp(showInfo: ShowInfo): number | undefined {
  const date = showInfo.nextEpisode?.first_aired || showInfo.tmdbShow?.first_air_date;
  if (!date) return undefined;
  const timestamp = new Date(date).getTime();
  return Number.isNaN(timestamp) ? undefined : timestamp;
}

export function compareWatchlistShows(a: ShowInfo, b: ShowInfo): number {
  const timeA = getFirstAirTimestamp(a);
  const timeB = getFirstAirTimestamp(b);
  if (timeA === undefined) return timeB === undefined ? 0 : 1;
  if (timeB === undefined) return -1;
  return timeA - timeB;
}
