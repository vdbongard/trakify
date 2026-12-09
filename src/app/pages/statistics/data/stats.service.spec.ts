import { TestBed } from '@angular/core/testing';
import { StatsService } from './stats.service';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import type { ShowsProgressOverviewMap } from '../../shows/data/show.service';
import { queryKeys } from '@shared/query-keys';
import { makeCompact, makeShow } from '@shared/mocks/mockProgress';
import type { ShowHidden } from '@type/Trakt';

describe('StatsService', () => {
  async function setup(): Promise<{ service: StatsService; queryClient: QueryClient }> {
    const queryClient = new QueryClient();
    await TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
      ],
    }).compileComponents();
    return {
      service: TestBed.inject(StatsService),
      queryClient,
    };
  }

  describe('getEpisodeStats', () => {
    it('keeps hidden shows in the totals but excludes them from the not-hidden counts', async () => {
      const { service, queryClient } = await setup();
      queryClient.setQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview(), {
        '1': makeCompact(10, 4),
        '2': makeCompact(8, 3),
      });
      queryClient.setQueryData<ShowHidden[]>(queryKeys.showsHidden(), [
        { show: makeShow(2, 'Hidden') } as ShowHidden,
      ]);

      const stats = service.getEpisodeStats()();
      expect(stats.episodesCount).toBe(18);
      expect(stats.watchedEpisodesCount).toBe(7);
      expect(stats.notHiddenEpisodesCount).toBe(10);
      expect(stats.notHiddenWatchedEpisodesCount).toBe(4);
    });
  });
});
