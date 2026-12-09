import { getShowPosterPath } from './getShowPosterPath';
import type { TmdbSeason, TmdbShow } from '@type/Tmdb';

const tmdbShow = {
  poster_path: '/show.jpg',
  seasons: [
    { season_number: 1, poster_path: '/season-1.jpg' },
    { season_number: 2, poster_path: null },
  ],
} as unknown as TmdbShow;

describe('getShowPosterPath', () => {
  it('falls back to the show poster when the show does not list the season', () => {
    expect(getShowPosterPath(tmdbShow, 3)).toBe('/show.jpg');
  });

  it('returns the season detail poster when no season number is known', () => {
    const tmdbSeason = { poster_path: '/season.jpg' } as unknown as TmdbSeason;

    expect(getShowPosterPath(tmdbShow, undefined, tmdbSeason)).toBe('/season.jpg');
  });

  it('returns undefined when nothing has a poster', () => {
    expect(getShowPosterPath(undefined)).toBeUndefined();
    expect(getShowPosterPath({ poster_path: null } as unknown as TmdbShow, 1)).toBeUndefined();
  });
});
