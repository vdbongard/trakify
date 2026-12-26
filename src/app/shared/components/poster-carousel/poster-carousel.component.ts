import { NgOptimizedImage } from '@angular/common';
import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { IMAGE_PREFIX_W185, SHOWS_PAGE_SIZE } from '@constants';
import { PosterCacheService } from '@services/poster-cache.service';
import { TickerComponent } from '@shared/components/ticker/ticker.component';
import type { PosterCarouselItem } from '@type/PosterCarousel';

@Component({
  selector: 't-poster-carousel',
  imports: [NgOptimizedImage, RouterLink, MatIconModule, MatTooltipModule, TickerComponent],
  templateUrl: './poster-carousel.component.html',
  styleUrl: './poster-carousel.component.scss',
})
export class PosterCarouselComponent {
  heading = input.required<string>();
  headingId = input<string>();
  items = input<PosterCarouselItem[] | undefined>();
  emptyText = input<string>();
  pageSize = input<number>(SHOWS_PAGE_SIZE);
  resetKey = input<unknown>();
  hasMore = input<boolean>(false);

  loadMore = output<void>();

  private readonly posterCache = inject(PosterCacheService);

  trackElement = viewChild<ElementRef<HTMLElement>>('trackElement');
  loadMoreSentinel = viewChild<ElementRef<HTMLElement>>('loadMoreSentinel');
  posterElements = viewChildren<ElementRef<HTMLElement>>('posterElement');

  failedImages = signal<ReadonlySet<string>>(new Set());

  private readonly effectivePageSize = computed(() => Math.max(1, this.pageSize()));

  private readonly visibleCount = linkedSignal({
    source: () => ({ resetKey: this.resetKey(), pageSize: this.effectivePageSize() }),
    computation: ({ pageSize }) => pageSize,
  });

  visibleItems = computed<PosterCarouselItem[] | undefined>(() => {
    const items = this.items();
    if (items === undefined) return undefined;
    return items.slice(0, this.visibleCount());
  });

  private readonly visibleItemCount = computed(() => this.visibleItems()?.length ?? 0);

  private readonly hasMoreInternal = computed(() => {
    const items = this.items();
    return items !== undefined && items.length > this.visibleCount();
  });

  showLoadMoreSentinel = computed(() => this.hasMoreInternal() || this.hasMore());

  isEmpty = computed(() => {
    const items = this.items();
    return items !== undefined && items.length === 0 && Boolean(this.emptyText());
  });

  protected readonly IMAGE_PREFIX_W185 = IMAGE_PREFIX_W185;
  private activeOutboundElement?: HTMLElement;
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
        track.scrollLeft = 0;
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

  resolvedImagePath(item: PosterCarouselItem): string | null {
    const path = item.imagePath;
    if (!path) return null;
    return this.failedImages().has(this.imageKey(item, path)) ? null : path;
  }

  isMissingImage(item: PosterCarouselItem): boolean {
    return item.imagePath !== undefined && this.resolvedImagePath(item) === null;
  }

  isImageLoaded(path: string): boolean {
    return this.posterCache.getPaintedUrl(path) !== undefined;
  }

  onImageLoad(path: string, event: Event): void {
    this.posterCache.recordPosterFromEvent(path, event);
  }

  onImageError(item: PosterCarouselItem): void {
    const path = item.imagePath;
    if (!path) return;
    this.failedImages.update((failed) => new Set(failed).add(this.imageKey(item, path)));
  }

  setOutboundTransitionName(index: number, transitionName: string): void {
    this.clearOutboundTransitionName();
    if (!transitionName) return;
    const element = this.posterElements()[index]?.nativeElement;
    if (!element) return;
    element.style.setProperty('view-transition-name', transitionName);
    this.activeOutboundElement = element;
  }

  clearOutboundTransitionName(): void {
    this.activeOutboundElement?.style.removeProperty('view-transition-name');
    this.activeOutboundElement = undefined;
  }

  private handleReachEnd(): void {
    const pageSize = this.effectivePageSize();
    if (this.hasMoreInternal()) {
      this.visibleCount.update((count) => count + pageSize);
      return;
    }
    if (this.hasMore()) {
      const currentLength = this.items()?.length ?? 0;
      this.visibleCount.update((count) => Math.max(count, currentLength) + pageSize);
      this.loadMore.emit();
    }
  }

  private imageKey(item: PosterCarouselItem, path: string): string {
    return `${item.id}:${path}`;
  }
}
