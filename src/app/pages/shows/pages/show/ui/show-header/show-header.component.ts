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
import {
  DEFAULT_POSTER_URL,
  getStandInPosterUrl,
  isPosterUrlPainted,
  recordPaintedPoster,
  recordPaintedPosterUrl,
} from '@helper/posterCache';
import { ViewTransitionService } from '@services/view-transition.service';
import {
  clearOverviewInlineStyles,
  hasHeightTransition,
  measureCollapsedOverviewHeight,
  nextShowOverviewId,
  prefersReducedMotion,
} from './show-header.helpers';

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

  posterThumbnail = viewChild<ElementRef<HTMLElement>>('posterThumbnail');
  overviewWrapper = viewChild<ElementRef<HTMLElement>>('overviewWrapper');
  overviewText = viewChild<ElementRef<HTMLElement>>('overviewText');

  overviewOverflows = signal(false);
  observer = signal<IntersectionObserver | undefined>(undefined);

  private readonly overviewContent = computed(() => this.tmdbShow()?.overview);
  private readonly posterUrl = computed(() =>
    this.posterPath() ? IMAGE_PREFIX_W185 + this.posterPath() : undefined,
  );

  posterLoaded = computed(() => isPosterUrlPainted(this.posterUrl()));
  defaultPosterLoaded = computed(() => isPosterUrlPainted(DEFAULT_POSTER_URL));
  standInPosterUrl = computed(() =>
    getStandInPosterUrl(this.posterPath(), this.posterUrl(), this.tmdbShow()?.poster_path),
  );
  isDefaultPoster = computed(() =>
    Boolean(
      (this.tmdbShow() && !this.tmdbShow()?.poster_path) ||
      (this.show() && this.show()!.ids.tmdb == null),
    ),
  );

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
        clearOverviewInlineStyles(wrapper);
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

  onPosterLoad(event: Event): void {
    const posterPath = this.posterPath();
    const image = event.target as HTMLImageElement | null;
    const loadedUrl = image?.currentSrc || image?.src || this.posterUrl();
    if (posterPath && loadedUrl) {
      recordPaintedPoster(posterPath, loadedUrl);
    }
  }

  onDefaultPosterLoad(): void {
    recordPaintedPosterUrl(DEFAULT_POSTER_URL);
  }

  toggleOverview(): void {
    const wrapper = this.overviewWrapper()?.nativeElement;
    const overview = this.overviewText()?.nativeElement;
    const expanded = !this.isMoreOverviewShown();

    if (!wrapper || !overview || prefersReducedMotion() || !hasHeightTransition(wrapper)) {
      if (wrapper) {
        clearOverviewInlineStyles(wrapper);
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
      clearOverviewInlineStyles(wrapper);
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

    clearOverviewInlineStyles(event.currentTarget as HTMLElement);
  }

  private updateOverviewOverflow(wrapper: HTMLElement, overview: HTMLElement): void {
    const collapsedHeight = this.getCollapsedOverviewHeight(wrapper);
    const fullHeight = overview.getBoundingClientRect().height;
    this.overviewOverflows.set(fullHeight > collapsedHeight + OVERFLOW_TOLERANCE_PX);
  }

  private getCollapsedOverviewHeight(wrapper: HTMLElement): number {
    const { height, cachedMaxBlockSize } = measureCollapsedOverviewHeight(
      wrapper,
      this.collapsedOverviewHeightPx,
    );
    this.collapsedOverviewHeightPx = cachedMaxBlockSize;
    return height;
  }
}
