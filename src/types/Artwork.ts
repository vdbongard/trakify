export type ArtworkName = 'poster' | 'still' | 'profile';

export interface ArtworkSize {
  readonly width: number;
  readonly height: number;
}

export interface ArtworkResponsiveOptions {
  readonly srcset?: string;
  readonly srcsetWidths?: readonly number[];
  readonly sizes?: string;
}

export interface ArtworkFallbackOptions {
  readonly variant?: 'poster' | 'still';
  readonly alt?: string;
  readonly isMissing?: boolean;
  readonly placeholderAriaLabel?: string;
}

export interface ArtworkStandIn {
  readonly src?: string;
  readonly width?: number;
  readonly height?: number;
}

export interface ArtworkLoadingOptions {
  readonly priority?: boolean;
  readonly fetchPriority?: 'high' | 'low';
  readonly mode?: 'eager' | 'lazy';
  readonly disableFadeIn?: boolean;
  readonly standIn?: ArtworkStandIn;
}

export interface DetailHeaderArtwork {
  readonly path?: string | null;
  readonly fallbackStandInPath?: string | null;
  readonly alt?: string;
  readonly fallbackAlt?: string;
  readonly isMissing?: boolean;
  readonly disableFadeIn?: boolean;
  readonly transitionName?: string;
}
