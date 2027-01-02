import { Component, computed, inject, input, linkedSignal, viewChild } from '@angular/core';
import { DecimalPipe, formatDate } from '@angular/common';
import { EPISODE_STILL_TRANSITION_NAME, IMAGE_PREFIX_W300 } from '@constants';
import { episodeTitle as toEpisodeTitle } from '../../../../helpers/episode-title';
import { translated } from '@core/data/translations/translation.helpers';
import { ArtworkImageComponent } from '@shared/ui/artwork-image/artwork-image.component';
import { TickerComponent } from '@shared/ui/ticker/ticker.component';
import { TranslationService } from '@core/data/translations/translation.service';
import type { ArtworkFallbackOptions, ArtworkLoadingOptions, ArtworkSize } from '@type/Artwork';
import type { HistoryPlay } from '@type/trakt/show';
import type { TmdbEpisode } from '@type/tmdb/episode';
import type { TmdbShow } from '@type/tmdb/show';

@Component({
  selector: 't-history-item',
  imports: [DecimalPipe, ArtworkImageComponent, TickerComponent],
  templateUrl: './history-item.component.html',
  styleUrl: './history-item.component.scss',
})
export class HistoryItemComponent {
  play = input.required<HistoryPlay>();
  tmdbShow = input<TmdbShow>();
  tmdbEpisode = input<TmdbEpisode | null>();
  index = input<number>();

  private readonly translationService = inject(TranslationService);

  thumbnailArtwork = viewChild(ArtworkImageComponent);

  initialIndex = linkedSignal<number | undefined, number | undefined>({
    source: () => this.index(),
    computation: (index, previous) => previous?.value ?? index,
  });

  isPriority = computed(() => (this.initialIndex() ?? Infinity) <= 4);

  private translatedShow = computed(() =>
    translated(this.play().show, this.translationService.getShowTranslation(this.play().show)),
  );

  private translatedEpisode = computed(() => {
    const { show, episode } = this.play();
    return translated(
      episode,
      this.translationService.getEpisodeTranslation(show, episode.season, episode.number),
    );
  });

  showName = computed(() => this.tmdbShow()?.name || this.translatedShow().title);

  episodeTitle = computed(() =>
    toEpisodeTitle(this.translatedEpisode(), this.play().episode.number, this.tmdbEpisode()),
  );

  stillPath = computed(() => this.tmdbEpisode()?.still_path);
  stillSrc = computed(() => {
    const path = this.stillPath();
    return path ? IMAGE_PREFIX_W300 + path : undefined;
  });
  isStillMissing = computed(() => {
    const episode = this.tmdbEpisode();
    return episode !== undefined && !episode?.still_path;
  });
  artworkFallback = computed<ArtworkFallbackOptions>(() => ({
    variant: 'still',
    isMissing: this.isStillMissing(),
  }));
  artworkLoading = computed<ArtworkLoadingOptions>(() => ({
    priority: this.isPriority(),
  }));
  watchedAt = computed(() => formatDate(this.play().watched_at, 'HH:mm', 'en-US'));

  protected readonly THUMBNAIL_SIZE: ArtworkSize = { width: 300, height: 169 };

  prepareViewTransition(): void {
    this.thumbnailArtwork()?.setTransitionName(EPISODE_STILL_TRANSITION_NAME);
  }

  clearViewTransition(): void {
    this.thumbnailArtwork()?.setTransitionName(null);
  }
}
