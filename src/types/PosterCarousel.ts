import type { AppIconName } from '@core/media/app-icons';

export interface PosterCarouselBadge {
  icon: AppIconName;
  label: string;
}

export interface PosterCarouselItem {
  id: string | number;
  routerLink: string;
  navigationInfo?: unknown;
  navigationState?: object;
  /** TMDB image path when loaded, `null` when confirmed absent, `undefined` while still loading. */
  imagePath?: string | null;
  imageAlt: string;
  primaryText: string;
  secondaryText?: string;
  fallbackOverlayText?: string;
  tooltip?: string;
  badge?: PosterCarouselBadge | null;
  viewTransitionName?: string | null;
}
