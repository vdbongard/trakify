import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { PosterCacheService } from '@services/poster-cache.service';
import { tmdbImageLoader } from '@shared/tmdb-image-loader';
import type {
  ArtworkFallbackOptions,
  ArtworkLoadingOptions,
  ArtworkResponsiveOptions,
} from '@type/Artwork';

@Component({
  selector: 't-artwork-image',
  templateUrl: './artwork-image.component.html',
  styleUrl: './artwork-image.component.scss',
})
export class ArtworkImageComponent {
  private static readonly fallbackConfig: Record<
    'poster' | 'still',
    { src: string; width: number; height: number }
  > = {
    poster: { src: PosterCacheService.defaultPosterUrl, width: 154, height: 231 },
    still: { src: PosterCacheService.defaultStillUrl, width: 800, height: 450 },
  };

  src = input<string | undefined>();
  width = input.required<number>();
  height = input.required<number>();
  alt = input<string>('');
  responsive = input<ArtworkResponsiveOptions>();
  fallback = input<ArtworkFallbackOptions>();
  loading = input<ArtworkLoadingOptions>();
  transitionName = input<string | null | undefined>();

  imageLoad = output<Event>();
  imageError = output<void>();

  private readonly posterCache = inject(PosterCacheService);

  imageElement = viewChild<ElementRef<HTMLElement>>('imageElement');

  private readonly hasFailed = linkedSignal<string | undefined, boolean>({
    source: this.src,
    computation: () => false,
  });

  activeSrc = computed(() => {
    const url = this.src();
    return url && !this.hasFailed() ? url : undefined;
  });

  showFallback = computed(
    () => !this.activeSrc() && (Boolean(this.fallback()?.isMissing) || this.hasFailed()),
  );

  private readonly fallbackConfig = computed(
    () => ArtworkImageComponent.fallbackConfig[this.fallback()?.variant ?? 'poster'],
  );

  fallbackSrc = computed(() => this.fallbackConfig().src);
  fallbackWidth = computed(() => this.fallbackConfig().width);
  fallbackHeight = computed(() => this.fallbackConfig().height);
  resolvedFallbackAlt = computed(() => this.fallback()?.alt ?? this.alt());

  resolvedSrcset = computed(() => {
    const responsive = this.responsive();
    if (responsive?.srcset) return responsive.srcset;
    const url = this.activeSrc();
    const widths = responsive?.srcsetWidths;
    if (!url || !widths?.length) return null;
    return widths.map((width) => `${tmdbImageLoader({ src: url, width })} ${width}w`).join(', ');
  });

  resolvedLoading = computed<'eager' | 'lazy'>(() => {
    const loading = this.loading();
    if (loading?.priority) return 'eager';
    return loading?.mode ?? 'lazy';
  });

  resolvedSizes = computed(() => {
    const responsive = this.responsive();
    const sizes = responsive?.sizes;
    if (!sizes) return null;
    if (this.resolvedLoading() === 'lazy' && responsive?.srcsetWidths?.length) {
      return `auto, ${sizes}`;
    }
    return sizes;
  });

  fetchPriority = computed(() => (this.loading()?.priority ? 'high' : null));

  isImageLoaded = computed(() => {
    const url = this.activeSrc();
    if (!url) return false;
    const responsive = this.responsive();
    const key = responsive?.cacheKey;
    if (key && responsive?.srcsetWidths?.length) {
      return this.posterCache.getPaintedUrl(key) !== undefined;
    }
    return this.posterCache.isUrlPainted(url);
  });

  isFallbackLoaded = computed(() => this.posterCache.isUrlPainted(this.fallbackSrc()));

  standInSrc = computed(() => this.loading()?.standIn?.src);

  isImageHidden = computed(
    () => !this.isImageLoaded() && !this.loading()?.disableFadeIn && !this.standInSrc(),
  );

  isFallbackHidden = computed(() => !this.isFallbackLoaded() && !this.loading()?.disableFadeIn);

  imageDecoding = computed(() => (this.isImageLoaded() ? 'sync' : null));
  fallbackDecoding = computed(() => (this.isFallbackLoaded() ? 'sync' : null));
  resolvedStandInWidth = computed(() => this.loading()?.standIn?.width ?? this.width());
  resolvedStandInHeight = computed(() => this.loading()?.standIn?.height ?? this.height());

  placeholderRole = computed(() => (this.fallback()?.placeholderAriaLabel ? 'img' : null));
  resolvedPlaceholderAriaLabel = computed(() => this.fallback()?.placeholderAriaLabel || null);
  resolvedTransitionName = computed(() => this.transitionName() || null);

  setTransitionName(name: string | null): void {
    const element = this.imageElement()?.nativeElement;
    if (!element) return;
    if (name) {
      element.style.setProperty('view-transition-name', name);
    } else {
      element.style.removeProperty('view-transition-name');
    }
  }

  onImageLoad(event: Event): void {
    const url = this.activeSrc();
    const responsive = this.responsive();
    const key = responsive?.cacheKey;
    if (key) {
      this.posterCache.recordPosterFromEvent(key, event, url);
      if (!responsive?.srcsetWidths?.length && !responsive?.srcset && url) {
        this.posterCache.recordUrl(url);
      }
    } else if (url) {
      this.posterCache.recordUrl(url);
    }
    this.imageLoad.emit(event);
  }

  onImageError(): void {
    this.hasFailed.set(true);
    this.imageError.emit();
  }

  onFallbackLoad(): void {
    this.posterCache.recordUrl(this.fallbackSrc());
  }
}
