export const queryKeys = {
  shows: () => ['show'] as const,
  show: (slug: string) => ['show', slug] as const,
  showPeople: (traktId?: number) => ['showPeople', traktId] as const,
  tmdbShows: () => ['tmdbShow'] as const,
  tmdbShowById: (tmdbId: number) => ['tmdbShow', tmdbId] as const,
  tmdbShow: (tmdbId: number | null | undefined, language: string) =>
    ['tmdbShow', tmdbId ?? null, language] as const,
  episodes: (traktId?: number) => ['episodes', traktId] as const,
  seasons: (traktId?: number) => ['seasons', traktId] as const,
  seasonEpisodes: (traktId?: number, seasonNumber?: number) =>
    ['seasonEpisodes', traktId, seasonNumber] as const,
  episodeDetails: () => ['episode'] as const,
  episodesByShowId: (traktId: number) => ['episode', traktId] as const,
  episode: (traktId?: number, seasonNumber?: number, episodeNumber?: number) =>
    ['episode', traktId ?? null, seasonNumber ?? null, episodeNumber ?? null] as const,
  showTranslations: () => ['showTranslation'] as const,
  showTranslationByShowId: (traktId: number) => ['showTranslation', traktId] as const,
  showTranslation: (traktId: number | undefined, language: string) =>
    ['showTranslation', traktId ?? null, language] as const,
  episodeTranslations: () => ['episodeTranslation'] as const,
  episodeTranslationsByShowId: (traktId: number) => ['episodeTranslation', traktId] as const,
  episodeTranslation: (
    traktId: number | undefined,
    seasonNumber: number | undefined,
    episodeNumber: number | undefined,
    language: string,
  ) =>
    [
      'episodeTranslation',
      traktId ?? null,
      seasonNumber ?? null,
      episodeNumber ?? null,
      language,
    ] as const,
  tmdbEpisodes: () => ['tmdbEpisode'] as const,
  tmdbEpisode: (tmdbId?: number | null, seasonNumber?: number, episodeNumber?: number) =>
    ['tmdbEpisode', tmdbId ?? null, seasonNumber, episodeNumber] as const,
  tmdbSeasons: () => ['tmdbSeason'] as const,
  tmdbSeason: (tmdbId?: number | null, seasonNumber?: number) =>
    ['tmdbSeason', tmdbId ?? null, seasonNumber] as const,
  showsWatched: () => ['showsWatched'] as const,
  showsHidden: () => ['showsHidden'] as const,
  showsProgressOverview: () => ['showsProgressOverview'] as const,
  showProgresses: () => ['showProgress'] as const,
  showProgress: (traktId?: number) => ['showProgress', traktId] as const,
  watchlist: () => ['watchlist'] as const,
  lists: () => ['lists'] as const,
  listItemsAll: () => ['listItems'] as const,
  listItems: (listId?: number) => ['listItems', listId ?? null] as const,
  history: () => ['history'] as const,
  stats: () => ['stats'] as const,
  lastActivity: () => ['lastActivity'] as const,
};
