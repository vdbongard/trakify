import {
  afterEveryRender,
  Component,
  computed,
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
import { ArtworkImageComponent } from '@shared/components/artwork-image/artwork-image.component';
import { ShowListItemContentComponent } from '@shared/components/shows/show-list-item-content/show-list-item-content.component';
import { ShowListItemActionsComponent } from './show-list-item-actions/show-list-item-actions.component';
import { ShowMeta } from '@type/Chip';
import { getShowId } from '@helper/IdGetters';
import { getShowPosterPath } from '@helper/getShowPosterPath';
import type { ShowProgressSummary } from '@type/ShowProgress';

@Component({
  selector: 't-show-list-item',
  imports: [ArtworkImageComponent, ShowListItemContentComponent, ShowListItemActionsComponent],
  templateUrl: './show-list-item.component.html',
  styleUrl: './show-list-item.component.scss',
})
export class ShowListItemComponent {
  private static readonly posterSrcsetWidths = [92, 154, 185, 342, 500] as const;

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

  posterArtwork = viewChild(ArtworkImageComponent);

  posterPath = computed(() => {
    const nextEpisode = this.progressView()?.nextEpisode;
    const seasonNumber =
      nextEpisode?.state === 'episode' || nextEpisode?.state === 'pending'
        ? nextEpisode.episode.season
        : undefined;
    return getShowPosterPath(this.tmdbShow(), seasonNumber, this.tmdbSeason());
  });

  posterSrc = computed(() => {
    const path = this.posterPath();
    return path ? IMAGE_PREFIX_W185 + path : undefined;
  });

  isPosterMissing = computed(() => {
    const tmdbShow = this.tmdbShow();
    return Boolean((tmdbShow && !tmdbShow.poster_path) || tmdbShow === null);
  });

  posterAlt = computed(() =>
    this.tmdbShow() || this.show()
      ? `${this.tmdbShow()?.name || this.show().title || 'Unknown show'} Poster`
      : 'Poster',
  );

  initialIndex = linkedSignal<number | undefined, number | undefined>({
    source: () => this.index(),
    computation: (index, previous) => previous?.value ?? index,
  });

  initialWithEagerImage = linkedSignal<boolean | undefined, boolean>({
    source: () => this.withEagerImage(),
    computation: (withEagerImage, previous) =>
      previous ? previous.value : Boolean(withEagerImage),
  });

  isPriority = computed(() => (this.initialIndex() ?? Infinity) <= 4);

  imageLoading = computed<'eager' | 'lazy' | undefined>(() =>
    !this.isPriority() && this.initialWithEagerImage() ? 'eager' : undefined,
  );

  protected readonly POSTER_SRCSET_WIDTHS = ShowListItemComponent.posterSrcsetWidths;

  constructor() {
    afterEveryRender(() => {
      this.setViewTransitionName();
    });
  }

  private setViewTransitionName(): void {
    const posterImage = this.posterArtwork()?.imageElement()?.nativeElement;
    if (!posterImage) return;
    if (this.withoutCustomProperty() || !this.show()) {
      posterImage.style.removeProperty('view-transition-name');
      return;
    }
    posterImage.style.setProperty('view-transition-name', getShowId(this.show()));
  }
}
