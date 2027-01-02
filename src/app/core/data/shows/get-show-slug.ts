import { Show } from '@type/trakt/show';

export function getShowSlug(show?: Show): string {
  if (!show) return '';
  if (isNaN(show.ids.slug as unknown as number)) return show.ids.slug;
  return show.ids.trakt + '';
}

export function matchShowSlug<T>(
  slug: string | undefined,
  getShow: (item: T) => Show,
): ((item: T) => boolean) | undefined {
  if (!slug) return undefined;
  return (item: T) => getShowSlug(getShow(item)) === slug;
}
