import { inject, Injectable } from '@angular/core';
import type { Show } from '@type/trakt/show';
import { EpisodeService } from '../../../pages/shows/data/episode.service';
import { TmdbService } from '../../../pages/shows/data/tmdb.service';
import { TranslationService } from '../../../pages/shows/data/translation.service';

@Injectable({
  providedIn: 'root',
})
export class ShowCacheCleanupService {
  private readonly tmdbService = inject(TmdbService);
  private readonly translationService = inject(TranslationService);
  private readonly episodeService = inject(EpisodeService);

  evictRemovedShow(show: Show): void {
    if (show.ids.tmdb != null) this.tmdbService.removeShow(show.ids.tmdb);
    this.translationService.removeShowTranslation(show.ids.trakt);
    this.episodeService.removeShowsEpisodes(show);
    this.translationService.removeShowsEpisodesTranslation(show);
  }
}
