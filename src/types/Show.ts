import { EpisodeFull, EpisodeProgress } from '@type/trakt/episode';
import { ShowProgress } from '@type/trakt/progress';
import { Show, ShowWatched } from '@type/trakt/show';
import { TmdbEpisode, TmdbSeason } from '@type/tmdb/episode';
import { TmdbShow } from '@type/tmdb/show';
import { ShowMeta } from '@type/Chip';
import type { ShowProgressSummary } from './ShowProgress';

export interface ShowInfo {
  show: Show;
  tmdbShow?: TmdbShow | null;
  tmdbSeason?: TmdbSeason | null;
  showProgress?: ShowProgress;
  progressView?: ShowProgressSummary;
  isFavorite?: boolean;
  isHidden?: boolean;
  isWatchlist?: boolean;
  nextEpisode?: EpisodeFull;
  nextEpisodeProgress?: EpisodeProgress;
  tmdbNextEpisode?: TmdbEpisode | null;
  showWatched?: ShowWatched;
  showMeta?: ShowMeta[];
}
