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

export interface EpisodeView {
  readonly show?: Show;
  readonly episode?: EpisodeFull;
  readonly tmdbEpisode?: TmdbEpisode;
  readonly episodeProgress?: EpisodeProgress;
}

export interface EpisodeLoadingState {
  readonly details?: boolean;
  readonly still?: boolean;
  readonly seen?: boolean;
}

export interface EpisodeStillLink {
  readonly url?: string;
  readonly episodeInfo?: EpisodeInfo;
}

export interface EpisodeStillTransition {
  readonly name?: string;
  readonly isTarget?: boolean;
}
