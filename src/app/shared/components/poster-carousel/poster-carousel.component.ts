import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { IMAGE_PREFIX_W185 } from '@constants';
import { createPagedSlice } from '@helper/pagedSlice';
import { ScrollbarHeightService } from '@services/scrollbar-height.service';
import { ArtworkImageComponent } from '@shared/components/artwork-image/artwork-image.component';
import { TickerComponent } from '@shared/components/ticker/ticker.component';
import type {
  ArtworkFallbackOptions,
  ArtworkLoadingOptions,
  ArtworkResponsiveOptions,
  ArtworkSize,
} from '@type/Artwork';
import type { PosterCarouselItem } from '@type/PosterCarousel';

@Component({
  selector: 't-poster-carousel',
  imports: [ArtworkImageComponent, RouterLink, MatIconModule, MatTooltipModule, TickerComponent],
  templateUrl: './poster-carousel.component.html',
  styleUrl: './poster-carousel.component.scss',
})
export class PosterCarouselComponent {
  private static readonly carouselSrcsetWidths = [92, 154, 185] as const;

  heading = input.required<string>();
  headingId = input<string>();
  items = input<PosterCarouselItem[] | undefined>();
  emptyText = input<string>();
  resetKey = input<unknown>();
  hasMore = input<boolean>(false);

  loadMore = output<void>();

  private readonly scrollbarHeight = inject(ScrollbarHeightService);

  trackElement = viewChild<ElementRef<HTMLElement>>('trackElement');
  loadMoreSentinel = viewChild<ElementRef<HTMLElement>>('loadMoreSentinel');
  posterArtworks = viewChildren(ArtworkImageComponent);

  failedImages = signal<ReadonlySet<string>>(new Set());

  private readonly allItems = computed<readonly PosterCarouselItem[]>(() => this.items() ?? []);

  visibleItems = computed<PosterCarouselItem[] | undefined>(() =>
    this.items() === undefined ? undefined : this.pagedItems.items(),
  );

  renderedItems = computed(() => {
    const items = this.visibleItems();
    if (!items) return undefined;
    return items.map((item) => {
      const src = this.resolvedImageSrc(item);
      const isMissing = item.imagePath !== undefined && src === undefined;
      const fallback: ArtworkFallbackOptions = {
        variant: 'poster',
        isMissing,
        placeholderAriaLabel: item.imageAlt,
      };
      return { item, src, isMissing, fallback };
    });
  });

  private readonly visibleItemCount = computed(() => this.visibleItems()?.length ?? 0);

  showLoadMoreSentinel = computed(() => this.pagedItems.hasMore() || this.hasMore());

  isEmpty = computed(() => {
    const items = this.items();
    return items !== undefined && items.length === 0 && Boolean(this.emptyText());
  });

  readonly horizontalScrollbarHeight = this.scrollbarHeight.horizontalScrollbarHeight;

  protected readonly CAROUSEL_SIZE: ArtworkSize = { width: 185, height: 278 };
  protected readonly CAROUSEL_LOADING: ArtworkLoadingOptions = { fetchPriority: 'low' };
  protected readonly CAROUSEL_RESPONSIVE: ArtworkResponsiveOptions = {
    srcsetWidths: PosterCarouselComponent.carouselSrcsetWidths,
    sizes: '(min-width: 576px) 144px, 80px',
  };

  private readonly pagedItems = createPagedSlice(this.allItems, {
    resetOn: () => this.resetKey(),
  });
  private activeOutboundArtwork?: ArtworkImageComponent;
  private lastResetKey: unknown;
  private hasInitializedResetKey = false;

  readonly resetTrackScroll = afterRenderEffect({
    write: () => {
      const key = this.resetKey();
      if (!this.hasInitializedResetKey) {
        this.hasInitializedResetKey = true;
        this.lastResetKey = key;
        return;
      }
      if (Object.is(key, this.lastResetKey)) return;
      this.lastResetKey = key;
      const track = this.trackElement()?.nativeElement;
      if (track) {
        track.scrollTo({ left: 0, behavior: 'instant' });
      }
    },
  });

  readonly observeHorizontalEnd = afterRenderEffect({
    read: (onCleanup) => {
      this.visibleItemCount();
      const track = this.trackElement()?.nativeElement;
      const sentinel = this.loadMoreSentinel()?.nativeElement;
      if (
        !track ||
        !sentinel ||
        !this.showLoadMoreSentinel() ||
        typeof IntersectionObserver === 'undefined'
      ) {
        return;
      }

      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            this.handleReachEnd();
          }
        },
        { root: track, rootMargin: '0px 300px 0px 0px' },
      );
      observer.observe(sentinel);
      onCleanup(() => observer.disconnect());
    },
  });

  resolvedImageSrc(item: PosterCarouselItem): string | undefined {
    const path = item.imagePath;
    if (!path) return undefined;
    if (this.failedImages().has(this.imageKey(item, path))) return undefined;
    return IMAGE_PREFIX_W185 + path;
  }

  onImageError(item: PosterCarouselItem): void {
    const path = item.imagePath;
    if (!path) return;
    this.failedImages.update((failed) => new Set(failed).add(this.imageKey(item, path)));
  }

  setOutboundTransitionName(index: number, transitionName: string): void {
    this.clearOutboundTransitionName();
    if (!transitionName) return;
    const artwork = this.posterArtworks()[index];
    if (!artwork) return;
    artwork.setTransitionName(transitionName);
    this.activeOutboundArtwork = artwork;
  }

  clearOutboundTransitionName(): void {
    this.activeOutboundArtwork?.setTransitionName(null);
    this.activeOutboundArtwork = undefined;
  }

  private handleReachEnd(): void {
    if (this.pagedItems.hasMore()) {
      this.pagedItems.loadNextPage();
      return;
    }
    if (this.hasMore()) {
      this.pagedItems.loadNextPage();
      this.loadMore.emit();
    }
  }

  private imageKey(item: PosterCarouselItem, path: string): string {
    return `${item.id}:${path}`;
  }
}
