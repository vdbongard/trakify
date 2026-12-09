import { episodeTitle } from './episodeTitle';
import { TmdbEpisode } from '@type/Tmdb';

describe('episodeTitle', () => {
  it('should return tmdbEpisode name if episode title is not present but tmdb name is', () => {
    const tmdbEpisode = { name: 'Ozymandias' } as TmdbEpisode;
    expect(episodeTitle(null, undefined, tmdbEpisode)).toBe('Ozymandias');
  });

  it('should return Episode {number} if neither name is present but episodeNumber is', () => {
    expect(episodeTitle(null, 10, null)).toBe('Episode 10');
  });
});
