import {
  booleanAttribute,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { IMAGE_PREFIX_W185 } from '@constants';
import { ArtworkImageComponent } from '@shared/components/artwork-image/artwork-image.component';
import { ShowListItemContentComponent } from '@shared/components/shows/show-list-item-content/show-list-item-content.component';
import { ShowListItemActionsComponent } from './show-list-item-actions/show-list-item-actions.component';
import { getShowPosterPath } from '@helper/getShowPosterPath';
import type {
  ArtworkFallbackOptions,
  ArtworkLoadingOptions,
  ArtworkResponsiveOptions,
  ArtworkSize,
} from '@type/Artwork';
import type { ShowInfo } from '@type/Show';
import { SHOW_LIST_CONTEXT } from '@shared/components/shows/show-list.context';

@Component({
  selector: 't-show-list-item',
  imports: [ArtworkImageComponent, ShowListItemContentComponent, ShowListItemActionsComponent],
  templateUrl: './show-list-item.component.html',
  styleUrl: './show-list-item.component.scss',
})
export class ShowListItemComponent {
  private static readonly posterSrcsetWidths = [92, 154, 185, 342, 500] as const;

  showInfo = input.required<ShowInfo>();
  index = input<number>();
  eagerImage = input(false, { transform: booleanAttribute });
  disableViewTransition = input(false, { transform: booleanAttribute });
  viewTransitionName = input<string | null>(null);

  private readonly listContext = inject(SHOW_LIST_CONTEXT, { optional: true });

  posterArtwork = viewChild(ArtworkImageComponent);

  show = computed(() => this.showInfo().show);
  tmdbShow = computed(() => this.showInfo().tmdbShow);

  showActionSlot = computed(() =>
    Boolean(this.listContext?.isLoggedIn() && this.listContext.actions()),
  );

  posterPath = computed(() => {
    const info = this.showInfo();
    const nextEpisode = info.progressView?.nextEpisode;
    const seasonNumber =
      nextEpisode?.state === 'episode' || nextEpisode?.state === 'pending'
        ? nextEpisode.episode.season
        : undefined;
    return getShowPosterPath(
      info.tmdbShow ?? undefined,
      seasonNumber,
      info.tmdbSeason ?? undefined,
    );
  });

  posterSrc = computed(() => {
    const path = this.posterPath();
    return path ? IMAGE_PREFIX_W185 + path : undefined;
  });

  isPosterMissing = computed(() => {
    const tmdbShow = this.tmdbShow();
    return Boolean(
      this.show().ids.tmdb == null || (tmdbShow && !tmdbShow.poster_path) || tmdbShow === null,
    );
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

  initialEagerImage = linkedSignal<boolean, boolean>({
    source: () => this.eagerImage(),
    computation: (eagerImage, previous) => (previous ? previous.value : eagerImage),
  });

  isPriority = computed(() => (this.initialIndex() ?? Infinity) <= 4);

  imageLoading = computed<'eager' | 'lazy' | undefined>(() =>
    !this.isPriority() && this.initialEagerImage() ? 'eager' : undefined,
  );

  posterFallback = computed<ArtworkFallbackOptions>(() => ({
    variant: 'poster',
    alt: 'Poster',
    isMissing: this.isPosterMissing(),
  }));

  posterLoading = computed<ArtworkLoadingOptions>(() => ({
    priority: this.isPriority(),
    mode: this.imageLoading(),
  }));

  isViewTransitionDisabled = computed(
    () => this.disableViewTransition() || Boolean(this.listContext?.isPosterTransitionDisabled?.()),
  );

  resolvedViewTransitionName = computed(() =>
    this.isViewTransitionDisabled() ? null : this.viewTransitionName(),
  );

  protected readonly POSTER_SIZE: ArtworkSize = { width: 185, height: 278 };
  protected readonly POSTER_RESPONSIVE: ArtworkResponsiveOptions = {
    srcsetWidths: ShowListItemComponent.posterSrcsetWidths,
    sizes: '(min-width: 1200px) 160px, (min-width: 576px) 128px, 80px',
  };

  setOutboundTransitionName(name: string | null): void {
    this.posterArtwork()?.setTransitionName(this.isViewTransitionDisabled() ? null : name);
  }
}
