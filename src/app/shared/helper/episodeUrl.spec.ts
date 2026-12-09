import { isEpisodeUrl } from './episodeUrl';
import { mockShow } from '@shared/mocks/mockShow';

describe('isEpisodeUrl', () => {
  const episode = { season: 2, number: 5 };
  const url = `/shows/s/${mockShow.ids.slug}/season/2/episode/5`;

  it('does not hold while the Show or the Episode is unknown', () => {
    expect(isEpisodeUrl(url, undefined, episode)).toBe(false);
    expect(isEpisodeUrl(url, mockShow, undefined)).toBe(false);
  });
});
