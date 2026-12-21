import {
  afterNextRender,
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  OnDestroy,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TmdbShow, Video } from '@type/tmdb/show';
import { Show, ShowWatched } from '@type/trakt/show';
import { NgOptimizedImage, NgTemplateOutlet } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  COLLAPSED_OVERVIEW_LINES,
  IMAGE_PREFIX_ORIGINAL,
  IMAGE_PREFIX_W185,
  OVERFLOW_TOLERANCE_PX,
  STYLESHEET_REMOVAL_TIMEOUT_MS,
} from '@constants';
import { getShowId } from '@helper/IdGetters';
import { addCss } from '@helper/addCss';
import { getTrailer } from '@helper/getTrailer';
import { ViewTransitionService } from '@services/view-transition.service';
import { nextShowOverviewId } from './show-header.helpers';

@Component({
  selector: 't-show-header',
  imports: [NgOptimizedImage, MatIconModule, MatButtonModule, MatTooltipModule, NgTemplateOutlet],
  templateUrl: './show-header.component.html',
  styleUrl: './show-header.component.scss',
})
export class ShowHeaderComponent implements OnDestroy {
  show = input<Show>();
  tmdbShow = input<TmdbShow>();
  posterPath = input<string>();
  showWatched = input<ShowWatched>();
  isLoggedIn = input<boolean>();
  isFavorite = input<boolean>();
  isSmall = input<boolean>();
  isNewShow = input<boolean>();
  isWatchlist = input<boolean>();
  disablePosterFadeIn = input<boolean>();

  addFavorite = output<Show>();
  removeFavorite = output<Show>();
  addToWatchlist = output<Show>();
  removeFromWatchlist = output<Show>();
  showTrailer = output<Video>();

  private readonly viewTransition = inject(ViewTransitionService);

  posterThumbnail = viewChild<ElementRef<HTMLImageElement>>('posterThumbnail');
  overviewWrapper = viewChild<ElementRef<HTMLElement>>('overviewWrapper');
  overviewText = viewChild<ElementRef<HTMLElement>>('overviewText');

  overviewOverflows = signal(false);
  observer = signal<IntersectionObserver | undefined>(undefined);
  posterLoaded = signal(false);

  private readonly overviewContent = computed(() => this.tmdbShow()?.overview);

  isMoreOverviewShown = linkedSignal<string | undefined, boolean>({
    source: this.overviewContent,
    computation: () => false,
  });

  showSubheading = computed(() => {
    const tmdbShow = this.tmdbShow();
    if (!tmdbShow) return;
    let heading = tmdbShow.status;
    if (tmdbShow.networks?.[0]) heading += ' · ' + tmdbShow.networks[0].name;
    return heading;
  });

  trailer = computed(() => getTrailer(this.tmdbShow()));
  hasVideoData = computed(() => this.tmdbShow()?.videos !== undefined);
  isTrailerDisabled = computed(() => this.hasVideoData() && !this.trailer());

  styleSheet: HTMLStyleElement | undefined;
  readonly overviewId = nextShowOverviewId();
  protected readonly IMAGE_PREFIX_W185 = IMAGE_PREFIX_W185;
  protected readonly IMAGE_PREFIX_ORIGINAL = IMAGE_PREFIX_ORIGINAL;
  protected readonly COLLAPSED_OVERVIEW_LINES = COLLAPSED_OVERVIEW_LINES;
  private collapsedOverviewHeightPx: number | undefined;

  readonly observeOverviewOverflow = afterRenderEffect({
    write: () => {
      this.overviewContent();
      this.collapsedOverviewHeightPx = undefined;
      const wrapper = this.overviewWrapper()?.nativeElement;
      const overview = this.overviewText()?.nativeElement;
      if (wrapper) {
        this.clearOverviewInlineStyles(wrapper);
      }
      return { wrapper, overview };
    },
    read: (elements, onCleanup) => {
      const { wrapper, overview } = elements();
      if (!wrapper || !overview) {
        this.overviewOverflows.set(false);
        return;
      }

      this.updateOverviewOverflow(wrapper, overview);

      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.updateOverviewOverflow(wrapper, overview));
      observer.observe(overview);
      onCleanup(() => observer.disconnect());
    },
  });

  constructor() {
    this.initPosterViewTransitionName();
    this.initPosterThumbnailOutOfView();
  }

  ngOnDestroy(): void {
    this.cleanUpPosterViewTransitionName();
    this.destroyPosterThumbnailOutOfView();
  }

  initPosterViewTransitionName(): void {
    afterNextRender(() => {
      const posterThumbnail = this.posterThumbnail()?.nativeElement;
      if (!posterThumbnail) return;

      posterThumbnail.style.setProperty('view-transition-name', getShowId(this.show()));

      this.styleSheet = addCss(
        `::view-transition-group(${getShowId(this.show())}) { z-index: 50; }`,
      );
    });
  }

  cleanUpPosterViewTransitionName(): void {
    const styleSheet = this.styleSheet;
    if (!styleSheet) return;

    this.styleSheet = undefined;

    const fallback = setTimeout(() => styleSheet.remove(), STYLESHEET_REMOVAL_TIMEOUT_MS);

    void this.viewTransition.whenFinished().then(() => {
      clearTimeout(fallback);
      styleSheet.remove();
    });
  }

  initPosterThumbnailOutOfView(): void {
    if (!window.IntersectionObserver) {
      return;
    }

    afterNextRender(() => {
      const posterThumbnail = this.posterThumbnail()?.nativeElement;
      if (!posterThumbnail) return;

      this.observer()?.observe(posterThumbnail);
    });

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          this.posterThumbnail()?.nativeElement.style.setProperty(
            'view-transition-name',
            getShowId(this.show()),
          );
        } else {
          this.posterThumbnail()?.nativeElement.style.removeProperty('view-transition-name');
        }
      });
    });

    this.observer.set(observer);
  }

  destroyPosterThumbnailOutOfView(): void {
    const posterThumbnail = this.posterThumbnail()?.nativeElement;
    if (!posterThumbnail) return;

    this.observer()?.unobserve(posterThumbnail);
  }

  toggleOverview(): void {
    const wrapper = this.overviewWrapper()?.nativeElement;
    const overview = this.overviewText()?.nativeElement;
    const expanded = !this.isMoreOverviewShown();

    if (
      !wrapper ||
      !overview ||
      this.prefersReducedMotion() ||
      !this.hasHeightTransition(wrapper)
    ) {
      if (wrapper) {
        this.clearOverviewInlineStyles(wrapper);
      }
      this.isMoreOverviewShown.set(expanded);
      return;
    }

    const from = wrapper.getBoundingClientRect().height;
    const fullHeight = overview.getBoundingClientRect().height;
    const to = expanded
      ? fullHeight
      : Math.min(fullHeight, this.getCollapsedOverviewHeight(wrapper));

    this.isMoreOverviewShown.set(expanded);

    if (Math.abs(to - from) < 1) {
      this.clearOverviewInlineStyles(wrapper);
      return;
    }

    wrapper.style.maxBlockSize = 'none';
    wrapper.style.height = `${from}px`;
    wrapper.getBoundingClientRect();
    wrapper.style.height = `${to}px`;
  }

  onOverviewTransitionEnd(event: TransitionEvent): void {
    if (event.propertyName !== 'height') return;
    if (event.target !== event.currentTarget) return;

    this.clearOverviewInlineStyles(event.currentTarget as HTMLElement);
  }

  private clearOverviewInlineStyles(wrapper: HTMLElement): void {
    wrapper.style.height = '';
    wrapper.style.maxBlockSize = '';
  }

  private updateOverviewOverflow(wrapper: HTMLElement, overview: HTMLElement): void {
    const collapsedHeight = this.getCollapsedOverviewHeight(wrapper);
    const fullHeight = overview.getBoundingClientRect().height;
    this.overviewOverflows.set(fullHeight > collapsedHeight + OVERFLOW_TOLERANCE_PX);
  }

  private getCollapsedOverviewHeight(wrapper: HTMLElement): number {
    const style = getComputedStyle(wrapper);
    const lineHeight = Number.parseFloat(style.lineHeight);
    if (Number.isFinite(lineHeight)) {
      return lineHeight * COLLAPSED_OVERVIEW_LINES;
    }
    const maxBlockSize = Number.parseFloat(style.maxBlockSize);
    if (Number.isFinite(maxBlockSize)) {
      this.collapsedOverviewHeightPx = maxBlockSize;
      return maxBlockSize;
    }
    if (this.collapsedOverviewHeightPx !== undefined) {
      return this.collapsedOverviewHeightPx;
    }
    return Number.parseFloat(style.fontSize) * 1.2 * COLLAPSED_OVERVIEW_LINES;
  }

  private hasHeightTransition(wrapper: HTMLElement): boolean {
    return getComputedStyle(wrapper)
      .transitionDuration.split(',')
      .some((duration) => Number.parseFloat(duration) > 0);
  }

  private prefersReducedMotion(): boolean {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
}
