import { pick } from '@helper/pick';
import type { TmdbEpisode, TmdbSeason, TmdbShow } from '@type/Tmdb';

export const TMDB_SHOW_EXTENDED_STRING =
  '?append_to_response=videos,external_ids,aggregate_credits';

export function pickTmdbEpisode(tmdbEpisode: TmdbEpisode): TmdbEpisode {
  return pick(
    tmdbEpisode,
    'air_date',
    'episode_number',
    'id',
    'name',
    'season_number',
    'still_path',
  );
}

export function parseTmdbShow(tmdbShow: TmdbShow): TmdbShow {
  const tmdbShowData = pick(
    tmdbShow,
    'aggregate_credits',
    'created_by',
    'episode_run_time',
    'external_ids',
    'first_air_date',
    'genres',
    'homepage',
    'id',
    'name',
    'networks',
    'next_episode_to_air',
    'number_of_episodes',
    'overview',
    'poster_path',
    'seasons',
    'status',
    'type',
    'videos',
    'vote_average',
    'vote_count',
  );
  if (tmdbShowData.next_episode_to_air) {
    tmdbShowData.next_episode_to_air = pickTmdbEpisode(tmdbShowData.next_episode_to_air);
  }
  if (tmdbShowData.aggregate_credits) {
    tmdbShowData.aggregate_credits = {
      cast: tmdbShowData.aggregate_credits.cast.slice(0, 20),
    };
  }
  if (tmdbShowData.videos) {
    tmdbShowData.videos = {
      results: tmdbShowData.videos.results.filter((video) =>
        ['Trailer', 'Teaser'].includes(video.type),
      ),
    };
  }
  return tmdbShowData;
}

export function parseTmdbSeason(tmdbSeason: TmdbSeason): TmdbSeason {
  const tmdbSeasonData = pick(tmdbSeason, 'episodes', 'id', 'name', 'poster_path');
  tmdbSeasonData.episodes = tmdbSeasonData.episodes.map((episode) =>
    pick(episode, 'air_date', 'episode_number', 'id', 'name', 'season_number'),
  );
  return tmdbSeasonData;
}
