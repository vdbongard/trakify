import { inject, Injectable, signal } from '@angular/core';
import type { Season, SeasonProgress } from '@type/trakt/episode';
import type { ShowProgress } from '@type/trakt/progress';
import type { Show } from '@type/trakt/show';
import { SeasonApiService } from './season.api.service';

@Injectable({
  providedIn: 'root',
})
export class SeasonService {
  private readonly seasonApi = inject(SeasonApiService);

  activeSeason = signal<Season | undefined>(undefined);

  getSeasonProgress(showProgress: ShowProgress, seasonNumber: number): SeasonProgress | undefined {
    return showProgress.seasons?.find((season) => season.number === seasonNumber);
  }

  async getSeasonFromNumber(seasonNumber: number, show: Show): Promise<Season | undefined> {
    const seasons = await this.seasonApi.fetchSeasons(show);
    return seasons?.find((season) => season.number === seasonNumber);
  }
}
