import { Component, computed, ElementRef, inject, input, viewChild } from '@angular/core';
import { BreadcrumbPart } from '@type/Breadcrumb';
import { Episode, EpisodeFull } from '@type/trakt/episode';
import { BreadcrumbComponent } from '../../../../ui/breadcrumb/breadcrumb.component';
import { DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { onKeyArrow } from '@shared/utils/on-key-arrow';
import { SwipeDirective } from '@shared/directives/swipe.directive';
import { clamp } from '../../../../helpers/clamp';
import { episodeTitle } from '../../../../helpers/episode-title';
import { TmdbEpisode } from '@type/tmdb/episode';

@Component({
  selector: 't-episode-header',
  imports: [
    BreadcrumbComponent,
    DatePipe,
    MatButtonModule,
    RouterLink,
    MatIconModule,
    SwipeDirective,
  ],
  templateUrl: './episode-header.component.html',
  styleUrl: './episode-header.component.scss',
})
export class EpisodeHeaderComponent {
  episodeNumber = input.required<string>();
  seasonNumber = input.required<string>();
  showSlug = input.required<string>();
  episode = input<EpisodeFull>();
  tmdbEpisode = input<TmdbEpisode>();
  breadcrumbParts = input<BreadcrumbPart[]>([]);
  episodes = input<Episode[]>();

  private readonly router = inject(Router);

  previousButton = viewChild('previousButton', { read: ElementRef });
  nextButton = viewChild('nextButton', { read: ElementRef });

  episodeTitle = computed(() => {
    const episode = this.episode();
    const tmdbEpisode = this.tmdbEpisode();
    if (!episode) return tmdbEpisode?.name ?? '';
    return episodeTitle(episode, parseInt(this.episodeNumber()), tmdbEpisode);
  });

  previousEpisodeLink = computed(() =>
    this.getEpisodeLink(this.episodeNumber(), this.seasonNumber(), this.showSlug(), -1),
  );

  nextEpisodeLink = computed(() =>
    this.getEpisodeLink(
      this.episodeNumber(),
      this.seasonNumber(),
      this.showSlug(),
      1,
      this.episodes()?.length,
    ),
  );

  constructor() {
    onKeyArrow({
      arrowLeft: () => this.previous(),
      arrowRight: () => this.next(),
    });
  }

  get back(): string {
    return this.router.url;
  }

  previous(event?: Event): void {
    if (event && this.isLightboxOpen(event)) return;
    this.previousButton()?.nativeElement.click();
  }

  next(event?: Event): void {
    if (event && this.isLightboxOpen(event)) return;
    this.nextButton()?.nativeElement.click();
  }

  isLightboxOpen(event: Event): boolean {
    return (event.target as HTMLElement).closest('.pswp') !== null;
  }

  getEpisodeLink(
    episode: string,
    season: string,
    show: string,
    counter: number,
    max?: number,
  ): string {
    const episodeNumber = parseInt(episode);

    if (isNaN(episodeNumber)) throw Error('Episode number not found (getEpisodeLink())');

    const episodeNumberWithCounter = episodeNumber + counter;

    const newEpisodeNumber = clamp(
      episodeNumberWithCounter,
      1,
      max ?? (Math.abs(episodeNumberWithCounter) || 1),
    );

    return `/shows/s/${show}/season/${season}/episode/${newEpisodeNumber}`;
  }
}
