import { pick } from '@helper/pick';
import type { TmdbEpisode, TmdbSeason } from '@type/tmdb/episode';
import type { TmdbShow, TmdbShowDetail } from '@type/tmdb/show';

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

export function parseTmdbShowSummary(tmdbShow: TmdbShow): TmdbShow {
  const tmdbShowData = pick(
    tmdbShow,
    'created_by',
    'episode_run_time',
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
    'vote_average',
    'vote_count',
  );
  if (tmdbShowData.next_episode_to_air) {
    tmdbShowData.next_episode_to_air = pickTmdbEpisode(tmdbShowData.next_episode_to_air);
  }
  return tmdbShowData;
}

export function parseTmdbShowDetail(tmdbShow: TmdbShow): TmdbShowDetail {
  const tmdbShowDetail: TmdbShowDetail = pick(
    tmdbShow,
    'aggregate_credits',
    'external_ids',
    'videos',
  );
  if (tmdbShowDetail.aggregate_credits) {
    tmdbShowDetail.aggregate_credits = {
      cast: tmdbShowDetail.aggregate_credits.cast.slice(0, 20),
    };
  }
  if (tmdbShowDetail.videos) {
    tmdbShowDetail.videos = {
      results: tmdbShowDetail.videos.results.filter((video) =>
        ['Trailer', 'Teaser'].includes(video.type),
      ),
    };
  }
  return tmdbShowDetail;
}

export function parseTmdbSeason(tmdbSeason: TmdbSeason): TmdbSeason {
  const tmdbSeasonData = pick(tmdbSeason, 'episodes', 'id', 'name', 'poster_path');
  tmdbSeasonData.episodes = tmdbSeasonData.episodes.map((episode) =>
    pick(episode, 'air_date', 'episode_number', 'id', 'name', 'season_number'),
  );
  return tmdbSeasonData;
}
