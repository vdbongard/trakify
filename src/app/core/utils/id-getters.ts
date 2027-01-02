import { EpisodeFull } from '@type/trakt/episode';
import { Show } from '@type/trakt/show';

export function getShowId(show?: Show): string {
  return 'show-' + (show?.ids.slug ?? '');
}

export function getShowWithEpisodeId(show?: Show, episode?: EpisodeFull): string {
  return 'show-' + (show?.ids.slug ?? '') + (episode?.ids.trakt ?? '');
}

export function getPersonId(identifier?: string | number | null): string {
  return identifier == null || identifier === '' ? '' : `person-${identifier}`;
}
