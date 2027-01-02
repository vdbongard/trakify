import { IMAGE_LOADER, type ImageLoaderConfig } from '@angular/common';
import type { Provider } from '@angular/core';

const TMDB_IMAGE_URL_PATTERN = /^(https:\/\/image\.tmdb\.org\/t\/p\/)([^/]+)(\/.+)$/;
const TMDB_POSTER_WIDTHS = [92, 154, 185, 342, 500, 780] as const;
const TMDB_POSTER_SIZES = new Set<string>([
  ...TMDB_POSTER_WIDTHS.map((width) => `w${width}`),
  'original',
]);

export function tmdbImageLoader(config: ImageLoaderConfig): string {
  const match = TMDB_IMAGE_URL_PATTERN.exec(config.src);
  if (!match || config.width == null) return config.src;
  const [, baseUrl, currentSize, imagePath] = match;
  if (!TMDB_POSTER_SIZES.has(currentSize)) return config.src;
  return `${baseUrl}${resolveTmdbPosterSize(config.width)}${imagePath}`;
}

export function provideTmdbImageLoader(): Provider {
  return {
    provide: IMAGE_LOADER,
    useValue: tmdbImageLoader,
  };
}

function resolveTmdbPosterSize(width: number): string {
  const bucket = TMDB_POSTER_WIDTHS.find((candidate) => candidate >= width);
  return bucket ? `w${bucket}` : 'original';
}
