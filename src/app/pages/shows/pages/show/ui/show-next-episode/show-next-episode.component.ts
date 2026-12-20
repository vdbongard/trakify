import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  OnDestroy,
  output,
  signal,
} from '@angular/core';
import { EpisodeFull, Show, ShowProgress, ShowWatched } from '@type/Trakt';
import { TmdbSeason, TmdbShow } from '@type/Tmdb';
import { BaseEpisodeComponent } from '@shared/components/episode/base-episode.component';
import { EpisodeCountComponent } from '@shared/components/episode-count/episode-count.component';
import { SeenParticlesComponent } from '@shared/components/seen-particles/seen-particles.component';
import { isEpisodeUrl } from '@helper/episodeUrl';
import { isShowEnded } from '@helper/isShowEnded';
import { EPISODE_STILL_TRANSITION_NAME } from '@constants';
import { EpisodeInfo, NextEpisode } from '@type/Episode';
import type { ShowProgressSummary } from '@type/ShowProgress';
import { ViewTransitionService } from '@services/view-transition.service';

@Component({
  selector: 't-show-next-episode',
  imports: [BaseEpisodeComponent, EpisodeCountComponent, SeenParticlesComponent],
  templateUrl: './show-next-episode.component.html',
  styleUrl: './show-next-episode.component.scss',
})
export class ShowNextEpisodeComponent implements OnDestroy {
  private viewTransition = inject(ViewTransitionService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  previousUrl = input<string>();
  nextEpisode = input<NextEpisode>();
  showProgress = input<ShowProgress>();
  progressView = input<ShowProgressSummary>();
  tmdbShow = input<TmdbShow>();
  tmdbSeason = input<TmdbSeason>();
  show = input<Show>();
  showWatched = input<ShowWatched>();
  isSeenLoading = input(false);
  seenFeedbackEpisodeId = input<number>();
  isLoggedIn = input<boolean>();
  isLoading = input<boolean>();
  isNewShow = input<boolean>();

  addEpisode = output<{ episode: EpisodeFull; show: Show }>();
  removeEpisode = output<{ episode: EpisodeFull; show: Show }>();

  episodes = computed(() => this.tmdbShow()?.number_of_episodes ?? 0);
  nextTraktEpisode = computed(() => this.nextEpisode()?.[0] ?? undefined);
  nextTmdbEpisode = computed(() => this.nextEpisode()?.[1] ?? undefined);
  isShowEnded = computed(() => this.tmdbShow() && isShowEnded(this.tmdbShow()!));

  private isReturningFromNextEpisode = computed(() =>
    isEpisodeUrl(this.previousUrl() ?? '', this.show(), this.nextTraktEpisode()),
  );

  private clickedStillTransitionName = signal<string | undefined>(undefined);

  private returnMorphRan = signal(false);

  private lastSeenBurstTimer?: ReturnType<typeof setTimeout>;
  private lastSeenBurst = signal<{ showId: number; origin: { x: number; y: number } } | undefined>(
    undefined,
  );

  lastSeenBurstOrigin = computed<{ x: number; y: number } | undefined>(() => {
    const burst = this.lastSeenBurst();
    if (!burst || this.nextTraktEpisode() || burst.showId !== this.show()?.ids.trakt) {
      return undefined;
    }
    return burst.origin;
  });

  constructor() {
    afterNextRender(() => {
      if (!this.isReturningFromNextEpisode()) return;
      void this.viewTransition.whenFinished().then(() => this.returnMorphRan.set(true));
    });
  }

  stillTransitionName = computed(() =>
    !this.returnMorphRan() &&
    this.isReturningFromNextEpisode() &&
    this.nextTmdbEpisode()?.still_path
      ? EPISODE_STILL_TRANSITION_NAME
      : this.clickedStillTransitionName(),
  );

  nextEpisodeInfo = computed<EpisodeInfo | undefined>(() => {
    const show = this.show();
    if (!show) return undefined;
    return { show, tmdbEpisode: this.nextTmdbEpisode() ?? undefined };
  });

  prepareStillTransition(): void {
    if (!this.nextTmdbEpisode()?.still_path) return;
    this.clickedStillTransitionName.set(EPISODE_STILL_TRANSITION_NAME);
  }

  onAddEpisode(event: { episode: EpisodeFull; show: Show }): void {
    const button =
      this.host.nativeElement.querySelector<HTMLButtonElement>('button.tertiary-button');
    if (button) {
      const rect = button.getBoundingClientRect();
      this.lastSeenBurst.set({
        showId: event.show.ids.trakt,
        origin: {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        },
      });
      clearTimeout(this.lastSeenBurstTimer);
      this.lastSeenBurstTimer = setTimeout(() => this.lastSeenBurst.set(undefined), 800);
    }
    this.addEpisode.emit(event);
  }

  ngOnDestroy(): void {
    clearTimeout(this.lastSeenBurstTimer);
  }

  isUnaired = computed(() => this.showProgress()?.aired === 0);
}
