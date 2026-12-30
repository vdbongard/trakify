import {
  booleanAttribute,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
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
import { ArtworkImageComponent } from '@shared/components/artwork-image/artwork-image.component';
import type {
  ArtworkFallbackOptions,
  ArtworkLoadingOptions,
  ArtworkResponsiveOptions,
  ArtworkSize,
} from '@type/Artwork';
import type { EpisodeStillLink, EpisodeStillTransition } from '@type/Episode';
import type { TmdbEpisode } from '@type/tmdb/episode';

@Component({
  selector: 't-episode-still',
  imports: [CommonModule, RouterLink, ArtworkImageComponent],
  templateUrl: './episode-still.component.html',
  styleUrl: './episode-still.component.scss',
})
export class EpisodeStillComponent {
  private static readonly lightboxDefaultWidth = 1920;
  private static readonly lightboxDefaultHeight = 1080;

  tmdbEpisode = input<TmdbEpisode>();
  hasEpisode = input(false, { transform: booleanAttribute });
  isStillLoading = input(false, { transform: booleanAttribute });
  priority = input(false, { transform: booleanAttribute });
  link = input<EpisodeStillLink>();
  transition = input<EpisodeStillTransition>();

  private readonly router = inject(Router);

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

  private readonly hasStillError = linkedSignal<string | undefined, boolean>({
    source: this.stillSrc,
    computation: () => false,
  });

  hasLightboxStill = computed(() => Boolean(this.stillSrc()) && !this.hasStillError());

  transitionName = computed(() => this.transition()?.name);
  isTransitionTarget = computed(() => Boolean(this.transition()?.isTarget));

  standInStillSrc = computed(() => {
    const stillPath = this.tmdbEpisode()?.still_path;
    return this.isTransitionTarget() && stillPath ? IMAGE_PREFIX_W300 + stillPath : undefined;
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

  isStillMissing = computed(
    () =>
      !this.stillSrc() &&
      !this.isStillLoading() &&
      Boolean(this.tmdbEpisode() || this.hasEpisode()),
  );

  fallbackAlt = computed(() => (this.link()?.url ? 'Open episode' : ''));

  artworkResponsive = computed<ArtworkResponsiveOptions>(() => ({
    srcset: this.stillSrcset(),
    sizes: '(min-width: 55rem) 53rem, calc(100vw - 2rem)',
  }));

  artworkFallback = computed<ArtworkFallbackOptions>(() => ({
    variant: 'still',
    alt: this.fallbackAlt(),
    isMissing: this.isStillMissing(),
  }));

  artworkLoading = computed<ArtworkLoadingOptions>(() => ({
    priority: this.priority(),
    disableFadeIn: this.isTransitionTarget(),
    standIn: this.standInStillSrc()
      ? { src: this.standInStillSrc(), width: 300, height: 169 }
      : undefined,
  }));

  lightboxHeight = computed(() => {
    const width = this.stillWidth();
    const height = this.stillHeight();
    if (!width || !height) return EpisodeStillComponent.lightboxDefaultHeight;
    return Math.round((EpisodeStillComponent.lightboxDefaultWidth * height) / width);
  });

  stateWithBack = computed<Record<string, unknown>>(() => ({
    back: this.router.url,
    episodeInfo: this.link()?.episodeInfo,
  }));

  protected readonly LIGHTBOX_WIDTH = EpisodeStillComponent.lightboxDefaultWidth;
  protected readonly STILL_SIZE: ArtworkSize = { width: 780, height: 439 };

  onStillImageLoad(event: Event): void {
    const image = event.target as HTMLImageElement | null;
    this.stillWidth.set(image?.naturalWidth);
    this.stillHeight.set(image?.naturalHeight);
  }

  onStillImageError(): void {
    this.hasStillError.set(true);
  }
}
