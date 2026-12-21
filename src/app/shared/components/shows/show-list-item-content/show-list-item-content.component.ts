import { Component, computed, input, output } from '@angular/core';
import { formatDate } from '@angular/common';
import { EpisodeFull } from '@type/trakt/episode';
import { ShowProgress } from '@type/trakt/progress';
import { Show, ShowWatched } from '@type/trakt/show';
import { TmdbSeason } from '@type/tmdb/episode';
import { TmdbShow } from '@type/tmdb/show';
import { TickerComponent } from '@shared/components/ticker/ticker.component';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { EpisodeCountComponent } from '@shared/components/episode-count/episode-count.component';
import { ShowProgressBarComponent } from './show-progress-bar/show-progress-bar.component';
import { ShowListItemDetailsComponent } from './show-list-item-details/show-list-item-details.component';
import { isShowEnded } from '@helper/isShowEnded';
import { getRelativeDate } from '@helper/getRelativeDate';
import { ShowMeta } from '@type/Chip';
import type { ShowProgressSummary } from '@type/ShowProgress';

@Component({
  selector: 't-show-list-item-content',
  imports: [
    TickerComponent,
    MatButtonModule,
    MatIconModule,
    EpisodeCountComponent,
    ShowProgressBarComponent,
    ShowListItemDetailsComponent,
  ],
  templateUrl: './show-list-item-content.component.html',
  styleUrl: './show-list-item-content.component.scss',
})
export class ShowListItemContentComponent {
  showProgress = input<ShowProgress>();
  progressView = input<ShowProgressSummary>();
  tmdbShow = input<TmdbShow>();
  tmdbSeason = input<TmdbSeason>();
  episode = input<EpisodeFull>();
  show = input<Show>();
  showMeta = input<ShowMeta[]>();
  showWatched = input<ShowWatched>();
  isLoggedIn = input<boolean>();
  isFavorite = input<boolean>();
  withYear = input<boolean>();
  withEpisode = input<boolean>();
  withFirstAirDate = input<boolean>();
  withEpisodesCount = input<boolean>();
  withProgressbar = input<boolean>();
  withRelativeDate = input<boolean>();

  addFavorite = output<Show>();
  removeFavorite = output<Show>();

  episodes = computed(() => this.tmdbShow()?.number_of_episodes ?? 0);
  network = computed(() => this.tmdbShow()?.networks?.[0]?.name);
  progress = computed(() => {
    const progressView = this.progressView();
    if (!progressView || !progressView.aired || progressView.aired <= 0) return 0;
    return ((progressView.completed ?? 0) / progressView.aired) * 100;
  });
  isShowEnded = computed(() => Boolean(this.tmdbShow() && isShowEnded(this.tmdbShow()!)));
  private airDate = computed(() => {
    const episodeFirstAired = this.episode()?.first_aired;
    if (episodeFirstAired) return episodeFirstAired;
    if (this.withFirstAirDate()) return this.tmdbShow()?.first_air_date || undefined;
    return undefined;
  });
  firstAiredDate = computed(() => {
    const date = this.airDate();
    if (!date || Number.isNaN(new Date(date).getTime())) return '';
    return formatDate(date, 'd. MMM. yyyy (E.)', 'en');
  });
  firstAiredRelativeDate = computed(() =>
    getRelativeDate(this.episode()?.first_aired ?? null, 'd. MMM. yyyy (E.)'),
  );
  episodeDate = computed(() =>
    this.withRelativeDate() && this.episode()?.first_aired
      ? this.firstAiredRelativeDate()
      : this.firstAiredDate(),
  );
  hasDetails = computed(
    () =>
      Boolean(
        this.withEpisode() &&
        (this.episode() ||
          !this.isShowEnded() ||
          (this.withFirstAirDate() && this.firstAiredDate())),
      ) || Boolean(this.showMeta()?.length),
  );

  preventEvent(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
  }
}
