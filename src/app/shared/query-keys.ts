export const queryKeys = {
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
  episode: (traktId?: number, seasonNumber?: number, episodeNumber?: number) =>
    ['episode', traktId, seasonNumber, episodeNumber] as const,
  upcomingEpisodeTranslation: (
    traktId?: number,
    seasonNumber?: number,
    episodeNumber?: number,
    language?: string,
  ) => ['upcomingEpisodeTranslation', traktId, seasonNumber, episodeNumber, language] as const,
  tmdbEpisodes: () => ['tmdbEpisode'] as const,
  tmdbEpisode: (tmdbId?: number | null, seasonNumber?: number, episodeNumber?: number) =>
    ['tmdbEpisode', tmdbId ?? null, seasonNumber, episodeNumber] as const,
  tmdbSeasons: () => ['tmdbSeason'] as const,
  tmdbSeason: (tmdbId?: number | null, seasonNumber?: number) =>
    ['tmdbSeason', tmdbId ?? null, seasonNumber] as const,
  showProgress: (traktId?: number) => ['showProgress', traktId] as const,
  listItems: (slug?: string) => ['listItems', slug] as const,
  history: () => ['history'] as const,
};
