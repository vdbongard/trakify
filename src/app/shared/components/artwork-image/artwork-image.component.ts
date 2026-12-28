import {
  booleanAttribute,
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
  cacheKey = input<string | undefined>();
  srcset = input<string | undefined>();
  srcsetWidths = input<readonly number[] | undefined>();
  sizes = input<string | undefined>();
  width = input.required<number>();
  height = input.required<number>();
  alt = input<string>('');
  fallbackAlt = input<string | undefined>();
  fallbackVariant = input<'poster' | 'still'>('poster');
  isMissing = input(false, { transform: booleanAttribute });
  priority = input(false, { transform: booleanAttribute });
  loading = input<'eager' | 'lazy' | undefined>();
  disableFadeIn = input(false, { transform: booleanAttribute });
  imageClass = input<string>('');
  placeholderClass = input<string>('');
  placeholderAriaLabel = input<string | undefined>();
  transitionName = input<string | null | undefined>();
  standInSrc = input<string | undefined>();
  standInClass = input<string>('');
  standInWidth = input<number | undefined>();
  standInHeight = input<number | undefined>();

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

  showFallback = computed(() => !this.activeSrc() && (this.isMissing() || this.hasFailed()));

  private readonly fallbackConfig = computed(
    () => ArtworkImageComponent.fallbackConfig[this.fallbackVariant()],
  );

  fallbackSrc = computed(() => this.fallbackConfig().src);
  fallbackWidth = computed(() => this.fallbackConfig().width);
  fallbackHeight = computed(() => this.fallbackConfig().height);
  resolvedFallbackAlt = computed(() => this.fallbackAlt() ?? this.alt());

  resolvedSrcset = computed(() => {
    const explicit = this.srcset();
    if (explicit) return explicit;
    const url = this.activeSrc();
    const widths = this.srcsetWidths();
    if (!url || !widths?.length) return null;
    return widths.map((width) => `${tmdbImageLoader({ src: url, width })} ${width}w`).join(', ');
  });

  resolvedLoading = computed<'eager' | 'lazy'>(() => {
    if (this.priority()) return 'eager';
    return this.loading() ?? 'lazy';
  });

  resolvedSizes = computed(() => {
    const sizes = this.sizes();
    if (!sizes) return null;
    if (this.resolvedLoading() === 'lazy' && this.srcsetWidths()?.length) {
      return `auto, ${sizes}`;
    }
    return sizes;
  });

  fetchPriority = computed(() => (this.priority() ? 'high' : null));

  isImageLoaded = computed(() => {
    const url = this.activeSrc();
    if (!url) return false;
    const key = this.cacheKey();
    if (key && this.srcsetWidths()?.length) {
      return this.posterCache.getPaintedUrl(key) !== undefined;
    }
    return this.posterCache.isUrlPainted(url);
  });

  isFallbackLoaded = computed(() => this.posterCache.isUrlPainted(this.fallbackSrc()));

  isImageHidden = computed(
    () => !this.isImageLoaded() && !this.disableFadeIn() && !this.standInSrc(),
  );

  isFallbackHidden = computed(() => !this.isFallbackLoaded() && !this.disableFadeIn());

  imageDecoding = computed(() => (this.isImageLoaded() ? 'sync' : null));
  fallbackDecoding = computed(() => (this.isFallbackLoaded() ? 'sync' : null));
  resolvedStandInWidth = computed(() => this.standInWidth() ?? this.width());
  resolvedStandInHeight = computed(() => this.standInHeight() ?? this.height());

  imageClasses = computed(() => {
    const extra = this.imageClass().trim();
    return extra ? `artwork-image ${extra}` : 'artwork-image';
  });

  standInClasses = computed(() => {
    const extra = this.standInClass().trim();
    return extra ? `artwork-stand-in ${extra}` : 'artwork-stand-in';
  });

  placeholderClasses = computed(() => {
    const extra = (this.placeholderClass() || this.imageClass()).trim();
    return extra ? `artwork-placeholder ${extra}` : 'artwork-placeholder';
  });

  placeholderRole = computed(() => (this.placeholderAriaLabel() ? 'img' : null));
  resolvedPlaceholderAriaLabel = computed(() => this.placeholderAriaLabel() || null);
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
    const key = this.cacheKey();
    if (key) {
      this.posterCache.recordPosterFromEvent(key, event, url);
      if (!this.srcsetWidths()?.length && !this.srcset() && url) {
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
