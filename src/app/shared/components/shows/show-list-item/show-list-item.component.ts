import {
  afterEveryRender,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import type { MatMenu } from '@angular/material/menu';
import type { EpisodeFull } from '@type/trakt/episode';
import type { ShowProgress } from '@type/trakt/progress';
import type { Show, ShowWatched } from '@type/trakt/show';
import type { TmdbSeason } from '@type/tmdb/episode';
import type { TmdbShow } from '@type/tmdb/show';
import { IMAGE_PREFIX_W185 } from '@constants';
import { NgOptimizedImage } from '@angular/common';
import { ShowListItemContentComponent } from '@shared/components/shows/show-list-item-content/show-list-item-content.component';
import { ShowListItemActionsComponent } from './show-list-item-actions/show-list-item-actions.component';
import { ShowMeta } from '@type/Chip';
import { getShowId } from '@helper/IdGetters';
import { getShowPosterPath } from '@helper/getShowPosterPath';
import {
  DEFAULT_POSTER_URL,
  getPaintedPosterUrl,
  isPosterUrlPainted,
  recordPaintedPoster,
  recordPaintedPosterUrl,
} from '@helper/posterCache';
import type { ShowProgressSummary } from '@type/ShowProgress';

@Component({
  selector: 't-show-list-item',
  imports: [NgOptimizedImage, ShowListItemContentComponent, ShowListItemActionsComponent],
  templateUrl: './show-list-item.component.html',
  styleUrl: './show-list-item.component.scss',
})
export class ShowListItemComponent {
  show = input.required<Show>();
  showMeta = input<ShowMeta[]>();
  showWatched = input<ShowWatched>();
  progress = input<ShowProgress>();
  progressView = input<ShowProgressSummary>();
  tmdbShow = input<TmdbShow>();
  tmdbSeason = input<TmdbSeason>();
  isLoggedIn = input<boolean>();
  isFavorite = input<boolean>();
  isHidden = input<boolean>();
  isWatchlist = input<boolean>();
  withEagerImage = input<boolean>();
  episode = input<EpisodeFull>();
  withYear = input<boolean>();
  withEpisode = input<boolean>();
  withFirstAirDate = input<boolean>();
  withAddButtons = input<boolean>();
  withEpisodesCount = input<boolean>();
  withProgressbar = input<boolean>();
  withRelativeDate = input<boolean>();
  withoutCustomProperty = input<boolean>();
  menu = input<MatMenu>();
  index = input<number>();

  addFavorite = output<Show>();
  removeFavorite = output<Show>();
  addShow = output<Show>();
  removeShow = output<Show>();

  posterImage = viewChild<ElementRef<HTMLImageElement>>('posterImage');

  posterPath = computed(() => {
    const nextEpisode = this.progressView()?.nextEpisode;
    const seasonNumber =
      nextEpisode?.state === 'episode' || nextEpisode?.state === 'pending'
        ? nextEpisode.episode.season
        : undefined;
    return getShowPosterPath(this.tmdbShow(), seasonNumber, this.tmdbSeason());
  });

  posterLoaded = computed(() => {
    const posterPath = this.posterPath();
    if (!posterPath) return isPosterUrlPainted(DEFAULT_POSTER_URL);
    return getPaintedPosterUrl(posterPath) !== undefined;
  });

  initialIndex = linkedSignal<number | undefined, number | undefined>({
    source: () => this.index(),
    computation: (index, previous) => previous?.value ?? index,
  });

  isPriority = computed(() => (this.initialIndex() ?? Infinity) <= 4);

  imageLoading = computed(() =>
    !this.isPriority() && this.withEagerImage() ? 'eager' : undefined,
  );

  protected readonly IMAGE_PREFIX_W185 = IMAGE_PREFIX_W185;

  constructor() {
    afterEveryRender(() => {
      this.setViewTransitionName();
    });
  }

  onPosterLoad(event: Event): void {
    const posterPath = this.posterPath();
    const image = event.target as HTMLImageElement | null;
    const loadedUrl = image?.currentSrc || image?.src;
    if (posterPath && loadedUrl) {
      recordPaintedPoster(posterPath, loadedUrl);
    }
  }

  onDefaultPosterLoad(): void {
    recordPaintedPosterUrl(DEFAULT_POSTER_URL);
  }

  private setViewTransitionName(): void {
    if (this.withoutCustomProperty() || !this.show()) return;
    this.posterImage()?.nativeElement.style.setProperty(
      'view-transition-name',
      getShowId(this.show()),
    );
  }
}
