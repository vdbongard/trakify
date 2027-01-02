import { EPISODE_URL } from '@constants';
import { getShowSlug } from '@core/data/shows/get-show-slug';
import type { Episode } from '@type/trakt/episode';
import type { Show } from '@type/trakt/show';

export function episodeUrlTarget(url: string): EpisodeUrlTarget | undefined {
  const match = EPISODE_URL.exec(url);
  if (!match) return undefined;

  const [, showSlug, season, number] = match;
  return { showSlug, season: Number(season), number: Number(number) };
}

export function isEpisodeUrl(
  url: string,
  show: Show | undefined,
  episode: Pick<Episode, 'season' | 'number'> | undefined,
): boolean {
  const target = episodeUrlTarget(url);
  if (!target || !episode) return false;

  return (
    target.showSlug === getShowSlug(show) &&
    target.season === episode.season &&
    target.number === episode.number
  );
}

interface EpisodeUrlTarget {
  showSlug: string;
  season: number;
  number: number;
}
