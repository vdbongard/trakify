import { Component, computed, input, output } from '@angular/core';
import { TmdbShow, Video } from '@type/tmdb/show';
import { Show, ShowWatched } from '@type/trakt/show';
import { NgTemplateOutlet } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { getShowId } from '@helper/IdGetters';
import { getTrailer } from '@helper/getTrailer';
import { DetailHeaderComponent } from '@shared/components/detail-header/detail-header.component';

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
