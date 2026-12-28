import {
  afterNextRender,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { EpisodeFull } from '@type/trakt/episode';
import { ShowProgress } from '@type/trakt/progress';
import { Show, ShowWatched } from '@type/trakt/show';
import { TmdbShow } from '@type/tmdb/show';
import { BaseEpisodeComponent } from '@shared/components/episode/base-episode.component';
import { EpisodeCountComponent } from '@shared/components/episode-count/episode-count.component';
import { isEpisodeUrl } from '@helper/episodeUrl';
import { isShowEnded } from '@helper/isShowEnded';
import { EPISODE_STILL_TRANSITION_NAME } from '@constants';
import { EpisodeInfo, NextEpisode } from '@type/Episode';
import type { ShowProgressSummary } from '@type/ShowProgress';
import { ViewTransitionService } from '@services/view-transition.service';

@Component({
  selector: 't-show-next-episode',
  imports: [BaseEpisodeComponent, EpisodeCountComponent],
  templateUrl: './show-next-episode.component.html',
  styleUrl: './show-next-episode.component.scss',
})
export class ShowNextEpisodeComponent {
  previousUrl = input<string>();
  nextEpisode = input<NextEpisode>();
  showProgress = input<ShowProgress>();
  progressView = input<ShowProgressSummary>();
  tmdbShow = input<TmdbShow>();
  show = input<Show>();
  showWatched = input<ShowWatched>();
  isSeenLoading = input(false);
  seenFeedbackEpisodeId = input<number>();
  isLoggedIn = input<boolean>();
  isLoading = input<boolean>();
  isDetailsLoading = input(false);
  isStillLoading = input(false);
  isNewShow = input<boolean>();

  addEpisode = output<{ episode: EpisodeFull; show: Show }>();
  removeEpisode = output<{ episode: EpisodeFull; show: Show }>();

  private readonly viewTransition = inject(ViewTransitionService);

  private clickedStillTransitionName = signal<string | undefined>(undefined);
  private returnMorphRan = signal(false);

  episodes = computed(() => this.tmdbShow()?.number_of_episodes ?? 0);
  nextTraktEpisode = computed(() => this.nextEpisode()?.[0] ?? undefined);
  nextTmdbEpisode = computed(() => this.nextEpisode()?.[1] ?? undefined);
  isShowEnded = computed(() => this.tmdbShow() && isShowEnded(this.tmdbShow()!));

  private isReturningFromNextEpisode = computed(() =>
    isEpisodeUrl(this.previousUrl() ?? '', this.show(), this.nextTraktEpisode()),
  );

  private heldNextEpisode = linkedSignal<number | undefined, NextEpisode | undefined>({
    source: () => this.show()?.ids.trakt,
    computation: () => undefined,
  });

  isHoldingLastEpisode = computed(
    () => this.heldNextEpisode() !== undefined && !this.nextTraktEpisode(),
  );

  displayedNextEpisode = computed(() =>
    this.nextTraktEpisode() ? this.nextEpisode() : this.heldNextEpisode(),
  );

  displayedTraktEpisode = computed(() => this.displayedNextEpisode()?.[0] ?? undefined);
  displayedTmdbEpisode = computed(() => this.displayedNextEpisode()?.[1] ?? undefined);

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
    return { show, tmdbEpisode: this.displayedTmdbEpisode() ?? undefined };
  });

  isUnaired = computed(() => this.showProgress()?.aired === 0);

  private readonly hasEpisodes = computed(() => {
    const tmdbShow = this.tmdbShow();
    return tmdbShow ? tmdbShow.number_of_episodes > 0 : Boolean(this.displayedTraktEpisode());
  });

  showNextEpisode = computed(() =>
    Boolean((this.displayedTraktEpisode() || this.isDetailsLoading()) && this.hasEpisodes()),
  );

  showNoNextEpisode = computed(
    () =>
      !this.isUnaired() &&
      !this.isDetailsLoading() &&
      ((Boolean(this.tmdbShow()) && !this.episodes()) ||
        (Boolean(this.showWatched()) &&
          !this.displayedTraktEpisode() &&
          !this.isShowEnded() &&
          (this.progressView() === undefined ||
            this.progressView()!.nextEpisode.state !== 'unknown'))),
  );

  constructor() {
    afterNextRender(() => {
      if (!this.isReturningFromNextEpisode()) return;
      void this.viewTransition.whenFinished().then(() => this.returnMorphRan.set(true));
    });
  }

  prepareStillTransition(): void {
    if (!this.nextTmdbEpisode()?.still_path) return;
    this.clickedStillTransitionName.set(EPISODE_STILL_TRANSITION_NAME);
  }

  onAddEpisode(event: { episode: EpisodeFull; show: Show }): void {
    this.heldNextEpisode.set(this.nextEpisode());
    this.addEpisode.emit(event);
  }

  onSeenBurstFinished(): void {
    this.heldNextEpisode.set(undefined);
  }
}
