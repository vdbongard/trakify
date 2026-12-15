import { computed, Injectable, signal } from '@angular/core';

@Injectable()
export class StressStats {
  count = signal(3);
  showStats = computed(() => ({ showsCount: this.count(), showsHiddenCount: 0 }));
  episodeStats = computed(() => ({
    episodesCount: this.count() === 1 ? 1 : this.count() * 1284,
    watchedEpisodesCount: this.count(),
    notHiddenEpisodesCount: this.count() === 1 ? 1 : this.count() * 1284,
    notHiddenWatchedEpisodesCount: this.count(),
  }));
}
