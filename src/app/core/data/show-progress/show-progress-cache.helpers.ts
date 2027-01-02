import { isFuture } from 'date-fns';
import { SYNTHETIC_EPISODE_TRAKT_ID } from '@constants';
import { markEpisodeWatched, unmarkEpisodeWatched } from '@core/data/episodes/episodes.helpers';
import { sum } from '@core/utils/sum';
import type { ShowsProgressOverviewMap } from '@type/ShowProgress';
import type { Episode, EpisodeFull, EpisodeProgress, SeasonProgress } from '@type/trakt/episode';
import type { ShowProgress, ShowProgressCompact } from '@type/trakt/progress';

export function applyEpisodeSeenToDetail(
  detail: ShowProgress,
  episode: Episode,
  now: string,
): ShowProgress {
  const nextDetail: ShowProgress = {
    ...detail,
    ...(detail.seasons
      ? {
          seasons: detail.seasons.map((season) => {
            if (season.number !== episode.season) return season;
            const completed = season.completed + 1;
            const aired = Math.max(season.aired, completed);
            const hasEpisode = season.episodes.some((item) => item.number === episode.number);
            const episodes = hasEpisode
              ? season.episodes.map((item) =>
                  item.number === episode.number
                    ? { ...item, completed: true, last_watched_at: now }
                    : item,
                )
              : [
                  ...season.episodes,
                  { number: episode.number, completed: true, last_watched_at: now },
                ];
            return { ...season, completed, aired, episodes };
          }),
        }
      : {}),
  };
  markEpisodeWatched(nextDetail, episode);
  return nextDetail;
}

export function applyEpisodeUnseenToDetail(detail: ShowProgress, episode: Episode): ShowProgress {
  const nextDetail: ShowProgress = {
    ...detail,
    ...(detail.seasons
      ? {
          seasons: detail.seasons.map((season) => {
            if (season.number !== episode.season) return season;
            return {
              ...season,
              completed: Math.max(season.completed - 1, 0),
              episodes: season.episodes.map((item) =>
                item.number === episode.number ? { ...item, completed: false } : item,
              ),
            };
          }),
        }
      : {}),
  };
  unmarkEpisodeWatched(nextDetail, episode);
  return nextDetail;
}

export function applyShowSeenToDetail(detail: ShowProgress, now: string): ShowProgress {
  return {
    ...detail,
    completed: detail.aired,
    next_episode: null,
    last_watched_at: now,
    ...(detail.seasons
      ? {
          seasons: detail.seasons.map((season) =>
            season.number === 0 ? season : completeSeasonProgress(season, now),
          ),
        }
      : {}),
  };
}

export function applySeasonSeenToDetail(
  detail: ShowProgress,
  seasonNumber: number,
  now: string,
): ShowProgress | undefined {
  if (!detail.seasons) return undefined;
  const targetSeason = detail.seasons.find((season) => season.number === seasonNumber);
  if (!targetSeason) return undefined;

  const delta = seasonNumber === 0 ? 0 : Math.max(targetSeason.aired - targetSeason.completed, 0);
  const nextSeasons = detail.seasons.map((season) =>
    season.number !== seasonNumber ? season : completeSeasonProgress(season, now),
  );
  const nextCompleted =
    seasonNumber === 0 ? detail.completed : Math.min(detail.aired, detail.completed + delta);

  let nextEpisode = detail.next_episode ?? null;
  if (nextEpisode?.season === seasonNumber) {
    nextEpisode = findNextUnwatchedEpisode(nextSeasons, seasonNumber);
  }

  return {
    ...detail,
    completed: nextCompleted,
    next_episode: nextEpisode,
    last_watched_at: now,
    seasons: nextSeasons,
  };
}

export function applySeasonUnseenToDetail(
  detail: ShowProgress,
  seasonNumber: number,
): ShowProgress | undefined {
  if (!detail.seasons) return undefined;
  const targetSeason = detail.seasons.find((season) => season.number === seasonNumber);
  if (!targetSeason) return undefined;

  const delta = seasonNumber === 0 ? 0 : targetSeason.completed;
  const nextSeasons = detail.seasons.map((season) => {
    if (season.number !== seasonNumber) return season;
    return {
      ...season,
      completed: 0,
      episodes: season.episodes.map((episode) => ({
        ...episode,
        completed: false,
        last_watched_at: null,
      })),
    };
  });

  const nextCompleted = Math.max(detail.completed - delta, 0);
  let nextEpisode = detail.next_episode ?? null;
  if (
    seasonNumber !== 0 &&
    targetSeason.episodes.length > 0 &&
    (!nextEpisode || seasonNumber < nextEpisode.season)
  ) {
    nextEpisode = {
      ids: { trakt: SYNTHETIC_EPISODE_TRAKT_ID },
      season: seasonNumber,
      number: targetSeason.episodes[0].number,
      title: null,
    };
  }

  return {
    ...detail,
    completed: nextCompleted,
    next_episode: nextEpisode,
    seasons: nextSeasons,
  };
}

export function reconcileAiredEpisodeIntoDetail(
  showProgress: ShowProgress,
  episodeData: EpisodeFull,
): ShowProgress | undefined {
  if (!episodeData.first_aired || isFuture(new Date(episodeData.first_aired))) {
    return undefined;
  }

  const existingSeasons = showProgress.seasons ?? [];
  const existingSeason = existingSeasons.find((season) => season.number === episodeData.season);
  if (existingSeason?.episodes.some((episode) => episode.number === episodeData.number)) {
    return undefined;
  }

  const episodeProgressNew: EpisodeProgress = {
    number: episodeData.number,
    completed: false,
    last_watched_at: null,
  };

  const nextSeasons: SeasonProgress[] = existingSeason
    ? existingSeasons.map((season) => {
        if (season.number !== episodeData.season) return season;
        const episodes = [...season.episodes, episodeProgressNew];
        return {
          ...season,
          episodes,
          aired: Math.max(season.aired, episodes.length),
        };
      })
    : [
        ...existingSeasons,
        {
          aired: 1,
          completed: 0,
          episodes: [episodeProgressNew],
          number: episodeData.season,
          title: null,
        },
      ];

  const nextAired = sum(
    nextSeasons.filter((season) => season.number !== 0).map((season) => season.aired),
  );

  return {
    ...showProgress,
    seasons: nextSeasons,
    aired: Math.max(showProgress.aired, nextAired),
  };
}

export function pruneOrphanedProgressOverview(
  overview: ShowsProgressOverviewMap,
  activeIds: ReadonlySet<number>,
): ShowsProgressOverviewMap | undefined {
  let isChanged = false;
  const nextOverview: ShowsProgressOverviewMap = {};
  for (const [showIdString, progress] of Object.entries(overview)) {
    const showId = Number(showIdString);
    if (progress && activeIds.has(showId)) {
      nextOverview[showIdString] = progress;
    } else {
      isChanged = true;
    }
  }
  return isChanged ? nextOverview : undefined;
}

export function mergeDetailIntoOverviewEntry(
  existing: ShowProgressCompact,
  detail: ShowProgress,
): ShowProgressCompact {
  return {
    ...existing,
    aired: detail.aired,
    completed: detail.completed,
    last_episode: detail.last_episode,
    last_watched_at: detail.last_watched_at ?? null,
    next_episode: detail.next_episode ?? null,
  };
}

function completeSeasonProgress(season: SeasonProgress, now: string): SeasonProgress {
  return {
    ...season,
    completed: Math.max(season.aired, season.episodes.length),
    episodes: season.episodes.map((episode) => ({
      ...episode,
      completed: true,
      last_watched_at: episode.last_watched_at ?? now,
    })),
  };
}

function findNextUnwatchedEpisode(
  seasons: SeasonProgress[],
  afterSeasonNumber: number,
): Episode | null {
  for (const season of seasons) {
    if (season.number === 0 || season.number <= afterSeasonNumber) continue;
    const unwatched = season.episodes.find((episode) => !episode.completed);
    if (unwatched) {
      return {
        ids: { trakt: SYNTHETIC_EPISODE_TRAKT_ID },
        season: season.number,
        number: unwatched.number,
        title: null,
      };
    }
  }
  return null;
}
