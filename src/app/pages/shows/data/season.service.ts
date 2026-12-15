import { inject, Injectable, signal } from '@angular/core';
import type { Season, SeasonProgress, Show, ShowProgress } from '@type/Trakt';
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
