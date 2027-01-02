import {
  afterNextRender,
  booleanAttribute,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { EpisodeFull } from '@type/trakt/episode';
import { Show } from '@type/trakt/show';
import { BaseEpisodeComponent } from '../../../../ui/base-episode/base-episode.component';
import { EpisodeCountComponent } from '@shared/ui/episode-count/episode-count.component';
import { EpisodeStillComponent } from '../../../../ui/episode-still/episode-still.component';
import { getShowSlug } from '@core/data/shows/get-show-slug';
import { isEpisodeUrl } from '../../../../helpers/episode-url';
import { isShowEnded } from '@core/data/shows/is-show-ended';
import { EPISODE_STILL_TRANSITION_NAME } from '@constants';
import type {
  EpisodeInfo,
  EpisodeLoadingState,
  EpisodeStillLink,
  EpisodeStillTransition,
  EpisodeView,
  NextEpisode,
} from '@type/Episode';
import type { ShowInfo } from '@type/Show';
import { ViewTransitionService } from '@core/transitions/view-transition.service';

@Component({
  selector: 't-show-next-episode',
  imports: [BaseEpisodeComponent, EpisodeCountComponent, EpisodeStillComponent],
  templateUrl: './show-next-episode.component.html',
  styleUrl: './show-next-episode.component.scss',
})
export class ShowNextEpisodeComponent {
  showInfo = input<ShowInfo>();
  nextEpisode = input<NextEpisode>();
  isLoading = input(false, { transform: booleanAttribute });
  loading = input<EpisodeLoadingState>();
  isLoggedIn = input(false, { transform: booleanAttribute });
  isNewShow = input<boolean>();
  seenFeedbackEpisodeId = input<number>();
  previousUrl = input<string>();

  addEpisode = output<{ episode: EpisodeFull; show: Show }>();
  removeEpisode = output<{ episode: EpisodeFull; show: Show }>();

  private readonly viewTransition = inject(ViewTransitionService);

  private clickedStillTransitionName = signal<string | undefined>(undefined);
  private returnMorphRan = signal(false);

  show = computed(() => this.showInfo()?.show);
  tmdbShow = computed(() => this.showInfo()?.tmdbShow ?? undefined);
  showWatched = computed(() => this.showInfo()?.showWatched);
  showProgress = computed(() => this.showInfo()?.showProgress);
  progressView = computed(() => (this.isLoggedIn() ? this.showInfo()?.progressView : undefined));
  isDetailsLoading = computed(() => Boolean(this.loading()?.details));
  isStillLoading = computed(() => Boolean(this.loading()?.still));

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

  episodeLink = computed(() => {
    const showSlug = getShowSlug(this.show());
    const episode = this.displayedTraktEpisode();
    if (showSlug === undefined || episode?.season === undefined || episode?.number === undefined) {
      return undefined;
    }
    return `/shows/s/${showSlug}/season/${episode.season}/episode/${episode.number}`;
  });

  stillLink = computed<EpisodeStillLink>(() => ({
    url: this.episodeLink(),
    episodeInfo: this.nextEpisodeInfo(),
  }));

  stillTransition = computed<EpisodeStillTransition>(() => ({
    name: this.stillTransitionName(),
  }));

  episodeView = computed<EpisodeView>(() => ({
    show: this.show(),
    episode: this.displayedTraktEpisode(),
    tmdbEpisode: this.displayedTmdbEpisode(),
  }));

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

  onStillClick(event: MouseEvent): void {
    if (event.button !== 0 || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) {
      return;
    }
    this.prepareStillTransition();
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
