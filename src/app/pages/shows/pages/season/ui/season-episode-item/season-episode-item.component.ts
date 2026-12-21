import { Component, computed, input, output } from '@angular/core';
import { MatCheckboxModule } from '@angular/material/checkbox';
import type { EpisodeFull } from '@type/trakt/episode';
import { SeasonProgress } from '@type/trakt/episode';
import { DatePipe } from '@angular/common';

@Component({
  selector: 't-season-episode-item',
  imports: [MatCheckboxModule, DatePipe],
  templateUrl: './season-episode-item.component.html',
  styleUrl: './season-episode-item.component.scss',
})
export class SeasonEpisodeItemComponent {
  index = input(0);
  seasonProgress = input<SeasonProgress>();
  episode = input<EpisodeFull>();
  isLoggedIn = input(false);

  add = output<EpisodeFull>();
  remove = output<EpisodeFull>();

  episodeProgress = computed(() => {
    if (!this.seasonProgress() || !this.episode()) return;
    return this.seasonProgress()?.episodes.find((episodeProgress) => {
      return episodeProgress.number === this.episode()!.number;
    });
  });

  episodeAirDate = computed(() => {
    return new Date(this.episode()?.first_aired + '');
  });

  episodeTitle = computed(() => {
    const episode = this.episode();
    const index = this.index();
    return episode?.title && episode?.number !== undefined
      ? episode.title + ' (' + episode.number + ')'
      : 'Episode ' + ((episode?.number ?? index) + 1);
  });

  currentDate = new Date();

  onClick(event: Event): void {
    event.stopPropagation();
    const episode = this.episode();
    if (!episode) return;
    if (this.episodeProgress()?.completed) {
      this.remove.emit(episode);
    } else {
      this.add.emit(episode);
    }
  }
}
