import {
  DEFAULT_POSTER_URL,
  getPaintedPosterUrl,
  isPosterUrlPainted,
  recordPaintedPoster,
  recordPaintedPosterUrl,
  resetPaintedPosters,
} from './posterCache';

describe('posterCache', () => {
  beforeEach(() => {
    resetPaintedPosters();
  });

  it('tracks painted poster URLs by both exact URL and poster path', () => {
    expect(isPosterUrlPainted('https://image.tmdb.org/t/p/w154/poster.jpg')).toBe(false);
    expect(getPaintedPosterUrl('/poster.jpg')).toBeUndefined();

    recordPaintedPoster('/poster.jpg', 'https://image.tmdb.org/t/p/w154/poster.jpg');

    expect(isPosterUrlPainted('https://image.tmdb.org/t/p/w154/poster.jpg')).toBe(true);
    expect(isPosterUrlPainted('https://image.tmdb.org/t/p/w185/poster.jpg')).toBe(false);
    expect(getPaintedPosterUrl('/poster.jpg')).toBe('https://image.tmdb.org/t/p/w154/poster.jpg');
  });

  it('tracks standalone poster URLs such as the default fallback poster', () => {
    expect(isPosterUrlPainted(DEFAULT_POSTER_URL)).toBe(false);

    recordPaintedPosterUrl(DEFAULT_POSTER_URL);

    expect(isPosterUrlPainted(DEFAULT_POSTER_URL)).toBe(true);
  });

  it('clears all recorded posters on reset', () => {
    recordPaintedPoster('/poster.jpg', 'https://image.tmdb.org/t/p/w154/poster.jpg');
    recordPaintedPosterUrl(DEFAULT_POSTER_URL);

    resetPaintedPosters();

    expect(isPosterUrlPainted('https://image.tmdb.org/t/p/w154/poster.jpg')).toBe(false);
    expect(isPosterUrlPainted(DEFAULT_POSTER_URL)).toBe(false);
    expect(getPaintedPosterUrl('/poster.jpg')).toBeUndefined();
  });
});
