import type { TmdbShow } from '@type/tmdb/show';

export function isShowEnded(tmdbShow: TmdbShow): boolean {
  return ['Ended', 'Canceled'].includes(tmdbShow.status);
}
