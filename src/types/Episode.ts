import { Episode, EpisodeFull, EpisodeProgress } from '@type/trakt/episode';
import { Show } from '@type/trakt/show';
import { TmdbEpisode } from '@type/tmdb/episode';

export type NextEpisode = [EpisodeFull | null, TmdbEpisode | null, EpisodeProgress | null];

export interface CustomEpisode {
  episode: Episode;
  watchedAt?: Date;
}

export interface EpisodeInfo {
  show: Show;
  tmdbEpisode?: TmdbEpisode | null;
}
