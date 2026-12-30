import { Component, computed, inject, input } from '@angular/core';
import { formatDate } from '@angular/common';
import { TickerComponent } from '@shared/components/ticker/ticker.component';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { EpisodeCountComponent } from '@shared/components/episode-count/episode-count.component';
import { ShowProgressBarComponent } from './show-progress-bar/show-progress-bar.component';
import { ShowListItemDetailsComponent } from './show-list-item-details/show-list-item-details.component';
import { isShowEnded } from '@helper/isShowEnded';
import { getRelativeDate } from '@helper/getRelativeDate';
import type { ShowInfo } from '@type/Show';
import { SHOW_LIST_CONTEXT } from '@shared/components/shows/show-list.context';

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
  showInfo = input.required<ShowInfo>();

  private readonly listContext = inject(SHOW_LIST_CONTEXT, { optional: true });

  display = computed(() => this.listContext?.display() ?? {});
  isLoggedIn = computed(() => this.listContext?.isLoggedIn() ?? false);
  show = computed(() => this.showInfo().show);
  tmdbShow = computed(() => this.showInfo().tmdbShow ?? undefined);
  episode = computed(() => this.showInfo().nextEpisode);
  episodes = computed(() => this.tmdbShow()?.number_of_episodes ?? 0);
  network = computed(() => this.tmdbShow()?.networks?.[0]?.name);
  progress = computed(() => {
    const progressView = this.showInfo().progressView;
    if (!progressView || !progressView.aired || progressView.aired <= 0) return 0;
    return ((progressView.completed ?? 0) / progressView.aired) * 100;
  });
  isShowEnded = computed(() => Boolean(this.tmdbShow() && isShowEnded(this.tmdbShow()!)));
  private airDate = computed(() => {
    const episodeFirstAired = this.episode()?.first_aired;
    if (episodeFirstAired) return episodeFirstAired;
    if (this.display().firstAirDate) return this.tmdbShow()?.first_air_date || undefined;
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
    this.display().relativeDate && this.episode()?.first_aired
      ? this.firstAiredRelativeDate()
      : this.firstAiredDate(),
  );
  hasDetails = computed(
    () =>
      Boolean(
        this.display().episode &&
        (this.episode() ||
          !this.isShowEnded() ||
          (this.display().firstAirDate && this.firstAiredDate())),
      ) || Boolean(this.showInfo().showMeta?.length),
  );

  onFavoriteClick(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    const show = this.show();
    if (this.showInfo().isFavorite) {
      this.listContext?.emitRemoveFavorite(show);
    } else {
      this.listContext?.emitAddFavorite(show);
    }
  }
}
