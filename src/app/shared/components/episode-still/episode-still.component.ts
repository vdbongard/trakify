import {
  booleanAttribute,
  Component,
  computed,
  ElementRef,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule, NgOptimizedImage } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IMAGE_PREFIX_ORIGINAL, IMAGE_PREFIX_W300 } from '@constants';
import type { EpisodeInfo } from '@type/Episode';
import type { TmdbEpisode } from '@type/tmdb/episode';
import { paintedStills } from './episode-still-cache';

@Component({
  selector: 't-episode-still',
  imports: [CommonModule, NgOptimizedImage, RouterLink],
  templateUrl: './episode-still.component.html',
  styleUrl: './episode-still.component.scss',
})
export class EpisodeStillComponent {
  tmdbEpisode = input<TmdbEpisode>();
  hasEpisode = input(false, { transform: booleanAttribute });
  withLink = input(false, { transform: booleanAttribute });
  episodeLink = input<string>();
  transitionName = input<string>();
  transitionTarget = input(false, { transform: booleanAttribute });
  episodeInfo = input<EpisodeInfo>();

  imageElement = viewChild<ElementRef<HTMLImageElement>>('imageElement');

  stillWidth = signal<number | undefined>(undefined);
  stillHeight = signal<number | undefined>(undefined);

  stillSrc = computed(() => {
    const stillPath = this.tmdbEpisode()?.still_path;
    return stillPath ? IMAGE_PREFIX_ORIGINAL + stillPath : undefined;
  });

  stillLoaded = computed(() => {
    const src = this.stillSrc();
    return src !== undefined && paintedStills().has(src);
  });

  stateWithBack = computed<Record<string, unknown>>(() => ({
    back: this.back,
    episodeInfo: this.episodeInfo(),
  }));

  back = history.state?.back;
  protected readonly IMAGE_PREFIX_W300 = IMAGE_PREFIX_W300;

  onStillImageLoad(): void {
    const src = this.stillSrc();
    if (src) paintedStills.update((painted) => new Set(painted).add(src));
    this.stillWidth.set(this.imageElement()?.nativeElement.naturalWidth);
    this.stillHeight.set(this.imageElement()?.nativeElement.naturalHeight);
  }
}
