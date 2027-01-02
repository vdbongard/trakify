import { formatDate } from '@angular/common';
import { Episode, EpisodeFull, SeasonProgress } from '@type/trakt/episode';
import { ShowProgress, ShowProgressCompact } from '@type/trakt/progress';
import { TmdbSeason } from '@type/tmdb/episode';
import { isPast } from 'date-fns';
import { SYNTHETIC_EPISODE_TRAKT_ID } from '@constants';
import { isNextEpisodeOrLater } from '@core/data/shows/shows.helpers';
import { pick } from '@core/utils/pick';

export function formatForTraktApi(date: Date): string {
  return formatDate(date, 'yyyy-MM-dd', 'en-US');
}

export function parseEpisode(episode: EpisodeFull): EpisodeFull {
  return pick(
    episode,
    'first_aired',
    'ids',
    'number',
    'overview',
    'season',
    'title',
    'translations',
  );
}

export interface MarkWatchedProgress {
  aired: number;
  completed: number;
  next_episode?: Episode | null;
}

export function isDetailedProgress(
  progress: ShowProgress | ShowProgressCompact | undefined,
): progress is ShowProgress {
  return !!progress && 'seasons' in progress;
}

export function advanceNextEpisode(nextEpisode: Episode): Episode {
  return {
    ids: { trakt: SYNTHETIC_EPISODE_TRAKT_ID },
    number: nextEpisode.number + 1,
    season: nextEpisode.season,
    title: null,
  };
}

export function markEpisodeWatched(progress: MarkWatchedProgress, episode: Episode): void {
  progress.completed++;
  if (progress.completed > progress.aired) progress.aired = progress.completed;
  if (isNextEpisodeOrLater(progress, episode) && progress.next_episode) {
    progress.next_episode = advanceNextEpisode(progress.next_episode);
  }
}

export function unmarkEpisodeWatched(progress: MarkWatchedProgress, episode: Episode): void {
  progress.completed = Math.max(progress.completed - 1, 0);

  if (progress.next_episode && isSameEpisodeOrEarlier(episode, progress.next_episode)) {
    progress.next_episode = episode;
  }
}

export function getAiredEpisodes(
  showProgress: ShowProgress,
  episode?: EpisodeFull | null,
  tmdbSeason?: TmdbSeason | null,
  seasonNumber?: number,
): number {
  let airedEpisodesByProgress = 0;

  if (seasonNumber) {
    const season = showProgress.seasons?.find((season) => season.number === seasonNumber);
    if (season) airedEpisodesByProgress = season.aired;
  } else {
    for (const season of showProgress.seasons ?? []) {
      if (season.number !== 0) airedEpisodesByProgress += season.aired;
    }
  }

  const airedEpisodesByDate = getAiredEpisodesByDate(
    showProgress,
    episode,
    tmdbSeason,
    seasonNumber,
  );

  return Math.max(airedEpisodesByProgress, airedEpisodesByDate);
}

export function getAiredEpisodesInSeason(
  seasonEpisodes: EpisodeFull[] | undefined,
  seasonProgress: SeasonProgress | undefined,
): number {
  const airedEpisodesByDate = seasonEpisodes
    ? seasonEpisodes.filter((seasonEpisode) =>
        seasonEpisode.first_aired ? isPast(seasonEpisode.first_aired) : false,
      ).length
    : 0;

  const airedEpisodesByProgress = seasonProgress ? seasonProgress.aired : 0;

  return Math.max(airedEpisodesByProgress, airedEpisodesByDate);
}

export function getRemainingEpisodes(
  showProgress: ShowProgress | undefined,
  episode: EpisodeFull | null,
  tmdbSeason: TmdbSeason | null,
): number {
  if (!showProgress || showProgress.completed <= 0) return -1;

  return getAiredEpisodes(showProgress, episode, tmdbSeason) - showProgress.completed;
}

function isSameEpisodeOrEarlier(episode: Episode, next: Episode): boolean {
  return (
    episode.season < next.season ||
    (episode.season === next.season && episode.number <= next.number)
  );
}

function getAiredEpisodesByDate(
  showProgress: ShowProgress,
  episode?: EpisodeFull | null,
  tmdbSeason?: TmdbSeason | null,
  seasonNumber?: number,
): number {
  let overallAired = 0;

  let seasonsProgress: SeasonProgress[] = [];
  if (seasonNumber) {
    const seasonProgress = showProgress.seasons?.find((season) => season.number === seasonNumber);
    if (seasonProgress) seasonsProgress = [seasonProgress];
  } else {
    seasonsProgress = (showProgress.seasons ?? []).filter((season) => season.number !== 0);
  }

  for (const seasonProgress of seasonsProgress) {
    if (episode?.season === seasonProgress.number && tmdbSeason?.episodes) {
      const currentSeasonEpisodesAired = tmdbSeason.episodes.filter((episode) =>
        episode.air_date ? isPast(episode.air_date) : false,
      ).length;

      overallAired += currentSeasonEpisodesAired;
      continue;
    }

    overallAired += seasonProgress.episodes.length;
  }

  return overallAired;
}
