import {
  afterNextRender,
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
import { NgTemplateOutlet } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  IMAGE_PREFIX_ORIGINAL,
  IMAGE_PREFIX_W185,
  STYLESHEET_REMOVAL_TIMEOUT_MS,
} from '@constants';
import { getShowId } from '@helper/IdGetters';
import { addCss } from '@helper/addCss';
import { getTrailer } from '@helper/getTrailer';
import { ArtworkImageComponent } from '@shared/components/artwork-image/artwork-image.component';
import { CollapsibleTextComponent } from '@shared/components/collapsible-text/collapsible-text.component';
import { PosterCacheService } from '@services/poster-cache.service';
import { ViewTransitionService } from '@services/view-transition.service';
import { createViewTransitionVisibilityObserver } from '@helper/viewTransitionVisibility';

@Component({
  selector: 't-show-header',
  imports: [
    ArtworkImageComponent,
    CollapsibleTextComponent,
    MatIconModule,
    MatButtonModule,
    MatTooltipModule,
    NgTemplateOutlet,
  ],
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

  posterThumbnail = viewChild('posterThumbnail', { read: ElementRef<HTMLElement> });

  observer = signal<IntersectionObserver | undefined>(undefined);

  readonly posterUrl = computed(() =>
    this.posterPath() ? IMAGE_PREFIX_W185 + this.posterPath() : undefined,
  );

  private readonly hasPosterError = linkedSignal<string | undefined, boolean>({
    source: this.posterPath,
    computation: () => false,
  });

  hasPoster = computed(() => Boolean(this.posterPath()) && !this.hasPosterError());

  standInPosterUrl = computed(() =>
    this.posterCache.getStandInUrl(
      this.posterPath(),
      this.posterUrl(),
      this.tmdbShow()?.poster_path,
    ),
  );
  isDefaultPoster = computed(() =>
    Boolean(
      this.hasPosterError() ||
      (this.tmdbShow() && !this.tmdbShow()?.poster_path) ||
      (this.show() && this.show()!.ids.tmdb == null),
    ),
  );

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
  canFavorite = computed(() => Boolean(this.tmdbShow() && this.showWatched() && this.show()));
  favoriteIcon = computed(() => (this.isFavorite() ? 'star' : 'star_outline'));
  showActions = computed(() => Boolean(this.show() && this.tmdbShow()));
  trailerTooltip = computed(() =>
    this.isTrailerDisabled() ? 'No trailer available for this show yet.' : '',
  );
  canToggleWatchlist = computed(() => Boolean(this.isLoggedIn() && this.isNewShow() === true));
  watchlistButtonLabel = computed(() =>
    this.isWatchlist() ? 'Remove from watchlist' : 'Add to watchlist',
  );

  styleSheet: HTMLStyleElement | undefined;
  protected readonly IMAGE_PREFIX_W185 = IMAGE_PREFIX_W185;
  protected readonly IMAGE_PREFIX_ORIGINAL = IMAGE_PREFIX_ORIGINAL;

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

  onPosterError(): void {
    this.hasPosterError.set(true);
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
}
