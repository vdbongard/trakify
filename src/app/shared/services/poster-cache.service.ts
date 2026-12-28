import { Injectable, signal } from '@angular/core';

@Injectable({
  providedIn: 'root',
})
export class PosterCacheService {
  static readonly defaultPosterUrl = '/poster.png';
  static readonly defaultStillUrl = '/still.png';

  private readonly paintedPosterUrls = signal<ReadonlySet<string>>(new Set());
  private readonly paintedPosterUrlsByPath = signal<ReadonlyMap<string, string>>(new Map());

  recordPoster(posterPath: string, imageUrl: string): void {
    if (!posterPath || !imageUrl) return;
    this.recordUrl(imageUrl);
    if (this.paintedPosterUrlsByPath().get(posterPath) === imageUrl) return;
    this.paintedPosterUrlsByPath.update((byPath) => new Map(byPath).set(posterPath, imageUrl));
  }

  recordPosterFromEvent(posterPath: string | undefined, event: Event, fallbackUrl?: string): void {
    const image = event.target as HTMLImageElement | null;
    const loadedUrl = image?.currentSrc || image?.src || fallbackUrl;
    if (posterPath && loadedUrl) {
      this.recordPoster(posterPath, loadedUrl);
    }
  }

  recordUrl(imageUrl: string): void {
    if (!imageUrl || this.paintedPosterUrls().has(imageUrl)) return;
    this.paintedPosterUrls.update((painted) => new Set(painted).add(imageUrl));
  }

  isUrlPainted(imageUrl: string | undefined): boolean {
    return imageUrl !== undefined && this.paintedPosterUrls().has(imageUrl);
  }

  getPaintedUrl(posterPath: string | null | undefined): string | undefined {
    if (!posterPath) return undefined;
    return this.paintedPosterUrlsByPath().get(posterPath);
  }

  getStandInUrl(
    posterPath: string | undefined,
    mainPosterUrl: string | undefined,
    fallbackPosterPath?: string | null,
  ): string | undefined {
    if (!posterPath || !mainPosterUrl || this.isUrlPainted(mainPosterUrl)) return undefined;
    const paintedUrl = this.getPaintedUrl(posterPath) ?? this.getPaintedUrl(fallbackPosterPath);
    return paintedUrl && paintedUrl !== mainPosterUrl ? paintedUrl : undefined;
  }
}
