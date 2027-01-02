import { booleanAttribute, Component, computed, inject, input, output } from '@angular/core';
import { BreakpointObserver } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { map } from 'rxjs';
import { SM } from '@constants';
import { Video } from '@type/tmdb/show';
import { Show } from '@type/trakt/show';
import type { DetailHeaderArtwork } from '@type/Artwork';
import type { ShowInfo } from '@type/Show';
import { getShowId } from '@shared/utils/id-getters';
import { getTrailer } from '../../../../helpers/get-trailer';
import { DetailHeaderComponent } from '@shared/ui/detail-header/detail-header.component';

@Component({
  selector: 't-show-header',
  imports: [
    DetailHeaderComponent,
    MatIconModule,
    MatButtonModule,
    MatTooltipModule,
    NgTemplateOutlet,
  ],
  templateUrl: './show-header.component.html',
  styleUrl: './show-header.component.scss',
})
export class ShowHeaderComponent {
  showInfo = input<ShowInfo>();
  posterPath = input<string>();
  isLoggedIn = input(false, { transform: booleanAttribute });
  isNewShow = input<boolean>();
  disablePosterFadeIn = input(false, { transform: booleanAttribute });

  addFavorite = output<Show>();
  removeFavorite = output<Show>();
  addToWatchlist = output<Show>();
  removeFromWatchlist = output<Show>();
  showTrailer = output<Video>();

  private readonly observer = inject(BreakpointObserver);

  isSmall = toSignal(
    this.observer.observe([`(max-width: ${SM})`]).pipe(map((breakpoint) => breakpoint.matches)),
  );

  show = computed(() => this.showInfo()?.show);
  tmdbShow = computed(() => this.showInfo()?.tmdbShow ?? undefined);
  showWatched = computed(() => this.showInfo()?.showWatched);
  isFavorite = computed(() => this.showInfo()?.isFavorite);
  isWatchlist = computed(() => this.showInfo()?.isWatchlist);

  isMissingPoster = computed(() =>
    Boolean(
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

  posterTransitionName = computed(() => (this.show() ? getShowId(this.show()) : ''));
  trailer = computed(() => getTrailer(this.tmdbShow()));
  hasVideoData = computed(() => this.tmdbShow()?.videos !== undefined);
  isTrailerDisabled = computed(() => this.hasVideoData() && !this.trailer());
  showTitle = computed(() => this.tmdbShow()?.name || this.show()?.title || 'Unknown show');
  posterAlt = computed(() =>
    this.tmdbShow() || this.show() ? `${this.showTitle()} Poster` : 'Poster',
  );
  headerArtwork = computed<DetailHeaderArtwork>(() => ({
    path: this.posterPath(),
    fallbackStandInPath: this.tmdbShow()?.poster_path,
    alt: this.posterAlt(),
    fallbackAlt: 'Poster',
    isMissing: this.isMissingPoster(),
    disableFadeIn: this.disablePosterFadeIn(),
    transitionName: this.posterTransitionName(),
  }));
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
