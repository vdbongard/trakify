import type { BreadcrumbPart } from '@type/Breadcrumb';
import { seasonTitle } from '@helper/seasonTitle';

export function buildShowBreadcrumbParts(
  showTitle: string,
  showSlug: string,
  season: string,
  seasonProgressTitle?: string | null,
  episode?: string,
): BreadcrumbPart[] {
  const parts: BreadcrumbPart[] = [
    {
      name: showTitle,
      link: `/shows/s/${showSlug}`,
    },
    {
      name: seasonTitle(season, seasonProgressTitle),
      link: `/shows/s/${showSlug}/season/${season}`,
    },
  ];
  if (episode !== undefined) {
    parts.push({
      name: `Episode ${episode}`,
      link: `/shows/s/${showSlug}/season/${season}/episode/${episode}`,
    });
  }
  return parts;
}
