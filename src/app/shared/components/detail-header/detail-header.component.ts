import {
  afterRenderEffect,
  booleanAttribute,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  OnDestroy,
  signal,
  viewChild,
} from '@angular/core';
import {
  IMAGE_PREFIX_ORIGINAL,
  IMAGE_PREFIX_W185,
  STYLESHEET_REMOVAL_TIMEOUT_MS,
} from '@constants';
import { addCss } from '@helper/addCss';
import { supportsViewTransitionClass } from '@helper/artworkViewTransition';
import { ArtworkImageComponent } from '@shared/components/artwork-image/artwork-image.component';
import { CollapsibleTextComponent } from '@shared/components/collapsible-text/collapsible-text.component';
import { PosterCacheService } from '@services/poster-cache.service';
import { ViewTransitionService } from '@services/view-transition.service';
import type {
  ArtworkFallbackOptions,
  ArtworkLoadingOptions,
  ArtworkSize,
  DetailHeaderArtwork,
} from '@type/Artwork';

@Component({
  selector: 't-detail-header',
  imports: [ArtworkImageComponent, CollapsibleTextComponent],
  templateUrl: './detail-header.component.html',
  styleUrl: './detail-header.component.scss',
})
export class DetailHeaderComponent implements OnDestroy {
  title = input<string>('');
  subheading = input<string | null | undefined>();
  overview = input<string | null | undefined>();
  overviewIdPrefix = input<string>('detail-overview');
  preserveOverviewLineBreaks = input(false, { transform: booleanAttribute });
  artwork = input<DetailHeaderArtwork>();

  private readonly viewTransition = inject(ViewTransitionService);
  private readonly posterCache = inject(PosterCacheService);

  private readonly artworkFrame = viewChild('artworkFrame', { read: ElementRef<HTMLElement> });

  private readonly isArtworkInView = signal(true);
  private readonly isTransitionSuppressed = signal(false);

  private readonly imagePath = computed(() => this.artwork()?.path);

  private readonly hasImageError = linkedSignal<string | null | undefined, boolean>({
    source: this.imagePath,
    computation: () => false,
  });

  readonly effectiveImagePath = computed(() => {
    const path = this.imagePath();
    return path && !this.hasImageError() ? path : undefined;
  });

  readonly imageUrl = computed(() => {
    const path = this.effectiveImagePath();
    return path ? IMAGE_PREFIX_W185 + path : undefined;
  });

  private readonly isMainImageLoaded = linkedSignal<string | undefined, boolean>({
    source: this.imageUrl,
    computation: (url) => this.posterCache.isUrlPainted(url),
  });

  readonly standInUrl = computed(() =>
    this.isMainImageLoaded()
      ? undefined
      : this.posterCache.getStandInUrl(
          this.effectiveImagePath(),
          this.imageUrl(),
          this.artwork()?.fallbackStandInPath,
        ),
  );

  readonly isDefaultImage = computed(
    () =>
      !this.effectiveImagePath() && (Boolean(this.artwork()?.isMissing) || this.hasImageError()),
  );

  readonly imageAlt = computed(() => this.artwork()?.alt ?? 'Poster');
  readonly resolvedFallbackAlt = computed(() => this.artwork()?.fallbackAlt ?? this.imageAlt());

  readonly artworkFallback = computed<ArtworkFallbackOptions>(() => ({
    variant: 'poster',
    alt: this.resolvedFallbackAlt(),
    isMissing: this.isDefaultImage(),
  }));

  readonly artworkLoading = computed<ArtworkLoadingOptions>(() => ({
    priority: true,
    disableFadeIn: this.artwork()?.disableFadeIn,
    standIn: this.standInUrl() ? { src: this.standInUrl() } : undefined,
  }));

  readonly activeTransitionName = computed(() => {
    const name = this.artwork()?.transitionName;
    return name && this.isArtworkInView() && !this.isTransitionSuppressed() ? name : null;
  });

  protected readonly IMAGE_PREFIX_ORIGINAL = IMAGE_PREFIX_ORIGINAL;
  protected readonly POSTER_SIZE: ArtworkSize = { width: 185, height: 278 };

  private styleSheet: HTMLStyleElement | undefined;
  private styleSheetTransitionName: string | undefined;
  private visibilityObserver: IntersectionObserver | undefined;

  readonly syncArtworkViewTransition = afterRenderEffect({
    write: (onCleanup) => {
      const element = this.artworkFrame()?.nativeElement;
      const transitionName = this.artwork()?.transitionName;
      if (!element || !transitionName) {
        if (!transitionName) {
          this.styleSheet?.remove();
          this.styleSheet = undefined;
          this.styleSheetTransitionName = undefined;
        }
        return;
      }

      this.replaceTransitionStyleSheet(transitionName);

      if (typeof window !== 'undefined' && window.IntersectionObserver) {
        this.visibilityObserver?.disconnect();
        this.visibilityObserver = new IntersectionObserver((entries) => {
          for (const entry of entries) {
            this.isArtworkInView.set(entry.isIntersecting);
          }
        });
        this.visibilityObserver.observe(element);
      }

      onCleanup(() => {
        this.visibilityObserver?.disconnect();
        this.visibilityObserver = undefined;
      });
    },
  });

  ngOnDestroy(): void {
    this.cleanUpTransitionStyleSheet();
  }

  onImageLoad(): void {
    this.isMainImageLoaded.set(true);
  }

  onImageError(): void {
    this.hasImageError.set(true);
  }

  setTransitionSuppressed(suppressed: boolean): void {
    this.isTransitionSuppressed.set(suppressed);
    const element = this.artworkFrame()?.nativeElement;
    if (!element) return;

    if (suppressed) {
      element.style.removeProperty('view-transition-name');
      return;
    }

    const transitionName = this.activeTransitionName();
    if (transitionName) {
      element.style.setProperty('view-transition-name', transitionName);
    }
  }

  private replaceTransitionStyleSheet(transitionName: string): void {
    if (supportsViewTransitionClass()) return;
    if (this.styleSheetTransitionName === transitionName && this.styleSheet) return;
    this.styleSheet?.remove();
    this.styleSheetTransitionName = transitionName;
    this.styleSheet = addCss(`::view-transition-group(${transitionName}) { z-index: 50; }`);
  }

  private cleanUpTransitionStyleSheet(): void {
    const styleSheet = this.styleSheet;
    if (!styleSheet) return;
    this.styleSheet = undefined;
    this.styleSheetTransitionName = undefined;

    const fallback = setTimeout(() => styleSheet.remove(), STYLESHEET_REMOVAL_TIMEOUT_MS);
    void this.viewTransition.whenFinished().then(() => {
      clearTimeout(fallback);
      styleSheet.remove();
    });
  }
}
