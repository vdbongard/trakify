import { getTrailer } from './getTrailer';
import { TmdbShow } from '@type/Tmdb';

describe('getTrailer', () => {
  it('should fallback to YouTube Teaser if Trailer is not present', () => {
    const tmdbShow = {
      videos: {
        results: [
          { site: 'YouTube', type: 'Teaser', name: 'Teaser Video' },
          { site: 'Vimeo', type: 'Trailer', name: 'Other Trailer' },
        ],
      },
    } as unknown as TmdbShow;

    const result = getTrailer(tmdbShow);
    expect(result?.type).toBe('Teaser');
    expect(result?.name).toBe('Teaser Video');
  });
});
