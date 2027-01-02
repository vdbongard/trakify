import { Component, computed, effect, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MatMenuModule } from '@angular/material/menu';
import { ShowsComponent } from '@shared/ui/shows/shows.component';
import type { ShowListDisplayOptions } from '@shared/ui/shows/show-list.context';
import { BaseEpisodeComponent } from '../features/shows/ui/base-episode/base-episode.component';
import { ErrorText } from '@shared/ui/error-text/error-text.component';
import { SpinnerComponent } from '@shared/ui/spinner/spinner.component';
import { ShowHeaderComponent } from '../features/shows/pages/show/ui/show-header/show-header.component';
import { ShowDetailsComponent } from '../features/shows/pages/show/ui/show-details/show-details.component';
import { ShowCastComponent } from '../features/shows/pages/show/ui/show-cast/show-cast.component';
import { SeasonEpisodesComponent } from '../features/shows/pages/season/ui/season-episodes/season-episodes.component';
import { ShowSeasonsComponent } from '../features/shows/pages/show/ui/show-seasons/show-seasons.component';
import StatisticsComponent from '../features/statistics/statistics.component';
import { StatsService } from '../features/statistics/data/stats.service';
import { queryOptions } from '@tanstack/angular-query';
import { queryKeys } from '@core/query/query-keys';
import type { EpisodeView } from '@type/Episode';
import type { TaggedQueryOptions } from '@type/Query';
import { StatsApiService } from '../features/statistics/data/stats.api.service';
import { DataMode, dataModes, makeStressShow, stressCast, stressShows } from './ui-stress.fixtures';
import { StressStats } from './stress-stats.service';

@Component({
  imports: [
    RouterLink,
    MatMenuModule,
    ShowsComponent,
    ShowHeaderComponent,
    ShowDetailsComponent,
    ShowCastComponent,
    BaseEpisodeComponent,
    SeasonEpisodesComponent,
    ShowSeasonsComponent,
    StatisticsComponent,
    ErrorText,
    SpinnerComponent,
  ],
  providers: [
    StressStats,
    {
      provide: StatsService,
      useFactory: (): Pick<StatsService, 'getShowStats' | 'getEpisodeStats'> => {
        const stats = inject(StressStats);
        return { getShowStats: () => stats.showStats, getEpisodeStats: () => stats.episodeStats };
      },
    },
    {
      provide: StatsApiService,
      useValue: {
        fetchStats: (): Promise<null> => Promise.resolve(null),
        statsQueryOptions: (): TaggedQueryOptions<null, ReturnType<typeof queryKeys.stats>> =>
          queryOptions({
            queryKey: queryKeys.stats(),
            queryFn: (): Promise<null> => Promise.resolve(null),
          }),
      },
    },
  ],
  selector: 't-ui-stress',
  styleUrl: './ui-stress.component.scss',
  templateUrl: './ui-stress.component.html',
})
export default class UiStressComponent {
  data = input<string>('demo');
  surface = input<string>('shows');

  private readonly router = inject(Router);
  private readonly stats = inject(StressStats);

  mode = computed<DataMode>(() => dataModes.find((mode) => mode === this.data()) ?? 'demo');
  rows = computed(() => stressShows(this.mode()));
  detail = computed(() => this.rows()[0] ?? makeStressShow(0, this.mode()));
  detailEpisodeView = computed<EpisodeView>(() => {
    const row = this.detail();
    return {
      show: row.show,
      episode: row.nextEpisode,
      tmdbEpisode: {
        id: 1,
        name: row.nextEpisode?.title ?? '',
        air_date: null,
        episode_number: 1,
        season_number: 1,
        still_path: null,
      },
    };
  });
  cast = computed(() => stressCast(this.mode()));

  episodes = computed(() =>
    this.rows().flatMap((row, index) =>
      row.nextEpisode ? [{ ...row.nextEpisode, season: 1, number: index + 1 }] : [],
    ),
  );

  modes = dataModes;
  surfaces = ['shows', 'show', 'season', 'episode', 'statistics', 'error'];

  labels: Record<DataMode, string> = {
    demo: 'Demo data',
    worst: 'Worst case',
    empty: 'Empty',
    one: 'One',
    huge: '1,284 rows',
    missingRole: 'Missing role',
    loading: 'Loading',
  };

  error = new Error(
    'Unable to load this show. Request to https://example.com/shows/donaudampfschifffahrtsgesellschaftskapitaen failed. Please try again.',
  );

  protected readonly SHOW_LIST_DISPLAY: ShowListDisplayOptions = {
    episode: true,
    episodesCount: true,
    progressBar: true,
    year: true,
  };

  readonly syncStatsCount = effect(() =>
    this.stats.count.set(
      this.mode() === 'empty' ? 0 : this.mode() === 'huge' ? 1284 : this.mode() === 'one' ? 1 : 3,
    ),
  );

  async select(data: DataMode): Promise<void> {
    await this.router.navigate([], { queryParams: { data }, queryParamsHandling: 'merge' });
  }
}
