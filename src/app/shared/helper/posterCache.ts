import { signal } from '@angular/core';

export const DEFAULT_POSTER_URL = '/poster.png';

const paintedPosterUrls = signal<ReadonlySet<string>>(new Set());
const paintedPosterUrlsByPath = signal<ReadonlyMap<string, string>>(new Map());

export function recordPaintedPoster(posterPath: string, imageUrl: string): void {
  if (!posterPath || !imageUrl) return;
  recordPaintedPosterUrl(imageUrl);
  if (paintedPosterUrlsByPath().get(posterPath) === imageUrl) return;
  paintedPosterUrlsByPath.update((byPath) => new Map(byPath).set(posterPath, imageUrl));
}

export function recordPaintedPosterUrl(imageUrl: string): void {
  if (!imageUrl || paintedPosterUrls().has(imageUrl)) return;
  paintedPosterUrls.update((painted) => new Set(painted).add(imageUrl));
}

export function isPosterUrlPainted(imageUrl: string | undefined): boolean {
  return imageUrl !== undefined && paintedPosterUrls().has(imageUrl);
}

export function getPaintedPosterUrl(posterPath: string | null | undefined): string | undefined {
  if (!posterPath) return undefined;
  return paintedPosterUrlsByPath().get(posterPath);
}

export function getStandInPosterUrl(
  posterPath: string | undefined,
  mainPosterUrl: string | undefined,
  fallbackPosterPath?: string | null,
): string | undefined {
  if (!posterPath || !mainPosterUrl || isPosterUrlPainted(mainPosterUrl)) return undefined;
  const paintedUrl = getPaintedPosterUrl(posterPath) ?? getPaintedPosterUrl(fallbackPosterPath);
  return paintedUrl && paintedUrl !== mainPosterUrl ? paintedUrl : undefined;
}

export function resetPaintedPosters(): void {
  paintedPosterUrls.set(new Set());
  paintedPosterUrlsByPath.set(new Map());
}
