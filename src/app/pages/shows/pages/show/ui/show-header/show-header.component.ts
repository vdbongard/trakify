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
import { PosterCacheService } from '@services/poster-cache.service';
import { ViewTransitionService } from '@services/view-transition.service';
import {
  clearCollapsibleInlineStyles,
  measureCollapsedTextHeight,
  nextCollapsibleTextId,
  toggleCollapsibleTextHeight,
} from '@helper/collapsibleText';
import { createViewTransitionVisibilityObserver } from '@helper/viewTransitionVisibility';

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
  private readonly posterCache = inject(PosterCacheService);

  posterThumbnail = viewChild<ElementRef<HTMLElement>>('posterThumbnail');
  overviewWrapper = viewChild<ElementRef<HTMLElement>>('overviewWrapper');
  overviewText = viewChild<ElementRef<HTMLElement>>('overviewText');

  overviewOverflows = signal(false);
  observer = signal<IntersectionObserver | undefined>(undefined);

  private readonly overviewContent = computed(() => this.tmdbShow()?.overview);
  private readonly posterUrl = computed(() =>
    this.posterPath() ? IMAGE_PREFIX_W185 + this.posterPath() : undefined,
  );

  posterLoaded = computed(() => this.posterCache.isUrlPainted(this.posterUrl()));
  defaultPosterLoaded = computed(() =>
    this.posterCache.isUrlPainted(PosterCacheService.defaultPosterUrl),
  );
  standInPosterUrl = computed(() =>
    this.posterCache.getStandInUrl(
      this.posterPath(),
      this.posterUrl(),
      this.tmdbShow()?.poster_path,
    ),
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
  showTitle = computed(() => this.tmdbShow()?.name || this.show()?.title || 'Unknown show');
  posterAlt = computed(() =>
    this.tmdbShow() || this.show() ? `${this.showTitle()} Poster` : 'Poster',
  );
  isPosterHidden = computed(
    () => !this.posterLoaded() && !this.disablePosterFadeIn() && !this.standInPosterUrl(),
  );
  isDefaultPosterHidden = computed(
    () => !this.defaultPosterLoaded() && !this.disablePosterFadeIn(),
  );
  canFavorite = computed(() => Boolean(this.tmdbShow() && this.showWatched() && this.show()));
  favoriteIcon = computed(() => (this.isFavorite() ? 'star' : 'star_outline'));
  isOverviewFaded = computed(() => this.overviewOverflows() && !this.isMoreOverviewShown());
  overviewToggleLabel = computed(() => (this.isMoreOverviewShown() ? 'less' : 'more'));
  showActions = computed(() => Boolean(this.show() && this.tmdbShow()));
  trailerTooltip = computed(() =>
    this.isTrailerDisabled() ? 'No trailer available for this show yet.' : '',
  );
  canToggleWatchlist = computed(() => Boolean(this.isLoggedIn() && this.isNewShow() === true));
  watchlistButtonLabel = computed(() =>
    this.isWatchlist() ? 'Remove from watchlist' : 'Add to watchlist',
  );

  styleSheet: HTMLStyleElement | undefined;
  readonly overviewId = nextCollapsibleTextId('show-overview');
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
        clearCollapsibleInlineStyles(wrapper);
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
    if (!window.IntersectionObserver) return;

    afterNextRender(() => {
      const posterThumbnail = this.posterThumbnail()?.nativeElement;
      if (posterThumbnail) this.observer()?.observe(posterThumbnail);
    });

    this.observer.set(
      createViewTransitionVisibilityObserver(
        () => this.posterThumbnail()?.nativeElement,
        () => getShowId(this.show()),
      ),
    );
  }

  destroyPosterThumbnailOutOfView(): void {
    const posterThumbnail = this.posterThumbnail()?.nativeElement;
    if (posterThumbnail) this.observer()?.unobserve(posterThumbnail);
  }

  onPosterLoad(event: Event): void {
    this.posterCache.recordPosterFromEvent(this.posterPath(), event, this.posterUrl());
  }

  onDefaultPosterLoad(): void {
    this.posterCache.recordUrl(PosterCacheService.defaultPosterUrl);
  }

  onFavoriteClick(): void {
    const show = this.show();
    if (!show) return;
    if (this.isFavorite()) this.removeFavorite.emit(show);
    else this.addFavorite.emit(show);
  }

  onTrailerClick(): void {
    const trailer = this.trailer();
    if (trailer) this.showTrailer.emit(trailer);
  }

  onWatchlistClick(): void {
    const show = this.show();
    if (!show) return;
    if (this.isWatchlist()) this.removeFromWatchlist.emit(show);
    else this.addToWatchlist.emit(show);
  }

  toggleOverview(): void {
    toggleCollapsibleTextHeight(
      this.overviewWrapper()?.nativeElement,
      this.overviewText()?.nativeElement,
      !this.isMoreOverviewShown(),
      (wrapper) => this.getCollapsedOverviewHeight(wrapper),
      (expanded) => this.isMoreOverviewShown.set(expanded),
    );
  }

  onOverviewTransitionEnd(event: TransitionEvent): void {
    if (event.propertyName !== 'height' || event.target !== event.currentTarget) return;
    clearCollapsibleInlineStyles(event.currentTarget as HTMLElement);
  }

  private updateOverviewOverflow(wrapper: HTMLElement, overview: HTMLElement): void {
    const collapsedHeight = this.getCollapsedOverviewHeight(wrapper);
    const fullHeight = overview.getBoundingClientRect().height;
    this.overviewOverflows.set(fullHeight > collapsedHeight + OVERFLOW_TOLERANCE_PX);
  }

  private getCollapsedOverviewHeight(wrapper: HTMLElement): number {
    const { height, cachedMaxBlockSize } = measureCollapsedTextHeight(
      wrapper,
      this.collapsedOverviewHeightPx,
    );
    this.collapsedOverviewHeightPx = cachedMaxBlockSize;
    return height;
  }
}
