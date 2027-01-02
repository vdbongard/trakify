import { Component, computed, ElementRef, inject, input, viewChild } from '@angular/core';
import { BreadcrumbPart } from '@type/Breadcrumb';
import { Season, SeasonProgress } from '@type/trakt/episode';
import type { ShowProgressSummary } from '@type/ShowProgress';
import { BreadcrumbComponent } from '../../../../ui/breadcrumb/breadcrumb.component';
import { MatButtonModule } from '@angular/material/button';
import { Router, RouterLink } from '@angular/router';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatIconModule } from '@angular/material/icon';
import { onKeyArrow } from '@shared/utils/on-key-arrow';
import { SwipeDirective } from '@shared/directives/swipe.directive';
import { clamp } from '../../../../helpers/clamp';
import { seasonTitle } from '../../../../helpers/season-title';

@Component({
  selector: 't-season-header',
  imports: [
    BreadcrumbComponent,
    MatButtonModule,
    RouterLink,
    MatProgressBarModule,
    MatIconModule,
    SwipeDirective,
  ],
  templateUrl: './season-header.component.html',
  styleUrl: './season-header.component.scss',
})
export class SeasonHeaderComponent {
  seasonNumber = input<string>();
  showSlug = input<string>();
  seasons = input<Season[]>();
  seasonProgress = input<SeasonProgress>();
  progressView = input<ShowProgressSummary>();
  breadcrumbParts = input<BreadcrumbPart[]>([]);

  private readonly router = inject(Router);

  previousButton = viewChild('previousButton', { read: ElementRef });
  nextButton = viewChild('nextButton', { read: ElementRef });

  seasonTitle = computed(() => seasonTitle(this.seasonNumber(), this.seasonProgress()?.title));

  previousSeasonLink = computed(() => {
    if (!this.seasons()) return null;
    if (!this.showSlug()) return null;
    if (!this.seasonNumber()) return null;
    return this.getSeasonLink(this.showSlug()!, this.seasonNumber()!, -1, this.seasons()!);
  });

  nextSeasonLink = computed(() => {
    if (!this.seasons()) return null;
    if (!this.showSlug()) return null;
    if (!this.seasonNumber()) return null;
    return this.getSeasonLink(this.showSlug()!, this.seasonNumber()!, 1, this.seasons()!);
  });

  episodesAired = computed(() => {
    const seasonNumber = Number(this.seasonNumber());
    if (!Number.isInteger(seasonNumber)) return 0;
    return this.progressView()?.seasons.get(seasonNumber)?.aired ?? 0;
  });

  isPreviousDisabled = computed(() => {
    const firstSeason = this.seasons()?.[0];
    return firstSeason !== undefined && this.seasonNumber() === `${firstSeason.number}`;
  });

  isNextDisabled = computed(() => {
    const lastSeason = this.seasons()?.at(-1);
    return lastSeason !== undefined && this.seasonNumber() === `${lastSeason.number}`;
  });

  progressPercentage = computed(() => {
    const progress = this.seasonProgress();
    return progress ? (progress.completed / this.episodesAired()) * 100 : 0;
  });

  constructor() {
    onKeyArrow({
      arrowLeft: () => void this.previous(),
      arrowRight: () => void this.next(),
    });
  }

  get back(): string {
    return this.router.url;
  }

  previous(): void {
    this.previousButton()?.nativeElement.click();
  }

  next(): void {
    this.nextButton()?.nativeElement.click();
  }

  getSeasonLink(
    show: string,
    season: string,
    counter: number,
    numbers: { number: number }[],
  ): string {
    const seasonNumber = parseInt(season);

    if (isNaN(seasonNumber)) throw Error('Season number not found (EpisodeLinkWithCounterPipe)');

    const seasonNumberWithCounter = seasonNumber + counter;

    const newSeasonNumber = clamp(
      seasonNumberWithCounter,
      numbers.at(0)!.number,
      numbers.at(-1)!.number,
    );

    return `/shows/s/${show}/season/${newSeasonNumber}`;
  }
}
