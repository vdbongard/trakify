import {
  booleanAttribute,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import {
  IMAGE_PREFIX_ORIGINAL,
  IMAGE_PREFIX_W1280,
  IMAGE_PREFIX_W300,
  IMAGE_PREFIX_W500,
  IMAGE_PREFIX_W780,
} from '@constants';
import type { EpisodeInfo } from '@type/Episode';
import type { TmdbEpisode } from '@type/tmdb/episode';
import { paintedStills } from './episode-still-cache';

@Component({
  selector: 't-episode-still',
  imports: [CommonModule, RouterLink],
  templateUrl: './episode-still.component.html',
  styleUrl: './episode-still.component.scss',
})
export class EpisodeStillComponent {
  private static readonly lightboxDefaultWidth = 1920;
  private static readonly lightboxDefaultHeight = 1080;

  tmdbEpisode = input<TmdbEpisode>();
  hasEpisode = input(false, { transform: booleanAttribute });
  isStillLoading = input(false, { transform: booleanAttribute });
  withLink = input(false, { transform: booleanAttribute });
  episodeLink = input<string>();
  transitionName = input<string>();
  transitionTarget = input(false, { transform: booleanAttribute });
  episodeInfo = input<EpisodeInfo>();
  priority = input(false, { transform: booleanAttribute });

  private readonly router = inject(Router);

  imageElement = viewChild<ElementRef<HTMLImageElement>>('imageElement');

  stillWidth = signal<number | undefined>(undefined);
  stillHeight = signal<number | undefined>(undefined);

  originalStillSrc = computed(() => {
    const stillPath = this.tmdbEpisode()?.still_path;
    return stillPath ? IMAGE_PREFIX_ORIGINAL + stillPath : undefined;
  });

  stillSrc = computed(() => {
    const stillPath = this.tmdbEpisode()?.still_path;
    return stillPath ? IMAGE_PREFIX_W780 + stillPath : undefined;
  });

  stillSrcset = computed(() => {
    const stillPath = this.tmdbEpisode()?.still_path;
    if (!stillPath) return undefined;
    return [
      `${IMAGE_PREFIX_W300}${stillPath} 300w`,
      `${IMAGE_PREFIX_W500}${stillPath} 500w`,
      `${IMAGE_PREFIX_W780}${stillPath} 780w`,
      `${IMAGE_PREFIX_W1280}${stillPath} 1280w`,
    ].join(', ');
  });

  lightboxHeight = computed(() => {
    const width = this.stillWidth();
    const height = this.stillHeight();
    if (!width || !height) return EpisodeStillComponent.lightboxDefaultHeight;
    return Math.round((EpisodeStillComponent.lightboxDefaultWidth * height) / width);
  });

  stillLoaded = computed(() => {
    const src = this.stillSrc();
    return src !== undefined && paintedStills().has(src);
  });

  stateWithBack = computed<Record<string, unknown>>(() => ({
    back: this.router.url,
    episodeInfo: this.episodeInfo(),
  }));

  protected readonly IMAGE_PREFIX_W300 = IMAGE_PREFIX_W300;
  protected readonly LIGHTBOX_WIDTH = EpisodeStillComponent.lightboxDefaultWidth;

  onStillImageLoad(): void {
    const src = this.stillSrc();
    if (src) paintedStills.update((painted) => new Set(painted).add(src));
    this.stillWidth.set(this.imageElement()?.nativeElement.naturalWidth);
    this.stillHeight.set(this.imageElement()?.nativeElement.naturalHeight);
  }
}
