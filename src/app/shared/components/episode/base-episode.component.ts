import {
  booleanAttribute,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { EpisodeFull } from '@type/trakt/episode';
import type { Show } from '@type/trakt/show';
import type {
  EpisodeLoadingState,
  EpisodeStillLink,
  EpisodeStillOptions,
  EpisodeView,
} from '@type/Episode';
import { DatePipe, DecimalPipe } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { getShowSlug } from '@helper/getShowSlug';
import { EpisodeStillComponent } from '@shared/components/episode-still/episode-still.component';
import { SeenParticlesComponent } from '@shared/components/seen-particles/seen-particles.component';

@Component({
  selector: 't-episode',
  imports: [
    RouterModule,
    DatePipe,
    DecimalPipe,
    MatButtonModule,
    EpisodeStillComponent,
    SeenParticlesComponent,
  ],
  templateUrl: './base-episode.component.html',
  styleUrl: './base-episode.component.scss',
})
export class BaseEpisodeComponent {
  episodeView = input<EpisodeView>();
  isLoggedIn = input(false, { transform: booleanAttribute });
  isNewShow = input(false, { transform: booleanAttribute });
  loading = input<EpisodeLoadingState>();
  seenFeedbackEpisodeId = input<number>();
  still = input<EpisodeStillOptions>();

  addEpisode = output<{ episode: EpisodeFull; show: Show }>();
  removeEpisode = output<{ episode: EpisodeFull; show: Show }>();
  seenBurstFinished = output<void>();
  stillClick = output<void>();

  private readonly router = inject(Router);

  seenClickBurst = signal(false);
  seenAction = signal<'seen' | 'unseen' | undefined>(undefined);

  show = computed(() => this.episodeView()?.show);
  episode = computed(() => this.episodeView()?.episode);
  tmdbEpisode = computed(() => this.episodeView()?.tmdbEpisode);
  episodeProgress = computed(() => this.episodeView()?.episodeProgress);

  isDetailsLoading = computed(() => Boolean(this.loading()?.details));
  isStillLoading = computed(() => Boolean(this.loading()?.still));
  isSeenLoading = computed(() => Boolean(this.loading()?.seen));

  showSlug = computed(() => getShowSlug(this.show()));

  isSeenFeedback = computed(
    () =>
      this.seenFeedbackEpisodeId() !== undefined &&
      this.episode()?.ids.trakt === this.seenFeedbackEpisodeId(),
  );

  seenButtonLabel = computed(() => {
    const action = this.isSeenLoading() || this.seenClickBurst() ? this.seenAction() : undefined;
    if (action) return action === 'seen' ? 'Mark as seen' : 'Mark as unseen';
    return this.episodeProgress()?.completed ? 'Mark as unseen' : 'Mark as seen';
  });

  episodeLink = computed(() => {
    const show = this.showSlug();
    const season = this.episode()?.season;
    const episode = this.episode()?.number;
    if (show === undefined || season === undefined || episode === undefined) return;
    return `/shows/s/${show}/season/${season}/episode/${episode}`;
  });

  stillLink = computed<EpisodeStillLink | undefined>(() => {
    const stillOptions = this.still();
    if (!stillOptions?.withLink && !stillOptions?.episodeInfo) return undefined;
    return {
      url: stillOptions.withLink ? this.episodeLink() : undefined,
      episodeInfo: stillOptions.episodeInfo,
    };
  });

  isInFuture = computed(() => {
    const dateString = this.episode()?.first_aired;
    if (dateString === undefined) return false;
    if (dateString === null) return true;
    return new Date(dateString) > new Date();
  });

  showDescription = computed(() => Boolean(this.episode() || this.isDetailsLoading()));

  isDescriptionPending = computed(() => this.isDetailsLoading() && !this.episode()?.overview);

  isFirstAiredPending = computed(
    () => this.isDetailsLoading() && this.episode()?.first_aired === undefined,
  );

  get back(): string {
    return this.router.url;
  }

  onStillClick(event: MouseEvent): void {
    if (event.button !== 0 || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) {
      return;
    }
    this.stillClick.emit();
  }

  onSeenButtonClick(): void {
    const episode = this.episode();
    const show = this.show();
    if (!episode || !show) return;

    if (this.episodeProgress()?.completed) {
      this.seenAction.set('unseen');
      this.removeEpisode.emit({ episode, show });
      return;
    }

    this.seenAction.set('seen');
    this.seenClickBurst.set(true);
    this.addEpisode.emit({ episode, show });
  }

  onSeenBurstFinished(): void {
    this.seenClickBurst.set(false);
    this.seenBurstFinished.emit();
  }
}
