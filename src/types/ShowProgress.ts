import type { EpisodeFull } from '@type/trakt/episode';
import type { ShowProgress, ShowProgressCompact } from '@type/trakt/progress';
import type { TmdbSeason } from '@type/tmdb/episode';

export type ShowsProgressOverviewMap = Record<string, ShowProgressCompact | undefined>;

export type ProgressEntry = ShowProgress | ShowProgressCompact;

export type NextEpisodeState =
  | { state: 'unknown' }
  | { state: 'none' }
  | { state: 'pending'; episode: EpisodeFull }
  | { state: 'episode'; episode: EpisodeFull };

export interface SeasonProgressSummary {
  aired: number;
  remaining: number;
}

export interface ShowProgressSummary {
  aired: number | undefined;
  completed: number | undefined;
  remaining: number | undefined;
  nextEpisode: NextEpisodeState;
  seasons: Map<number, SeasonProgressSummary>;
  tmdbSeason: TmdbSeason | undefined;
}
