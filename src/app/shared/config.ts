import { TMDB_API_KEY, TRAKT_CLIENT_ID } from '@constants';
import type { InternalConfig } from '@type/Config';

export const Config: InternalConfig = {
  traktBaseUrl: 'https://api.trakt.tv',
  traktOptions: {
    headers: {
      'trakt-api-version': '2',
      'trakt-api-key': TRAKT_CLIENT_ID,
    },
  },
  tmdbBaseUrl: 'https://api.themoviedb.org/3',
  tmdbApiKey: TMDB_API_KEY,
};
