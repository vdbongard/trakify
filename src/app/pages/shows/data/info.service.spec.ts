import { TestBed } from '@angular/core/testing';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { InfoService } from './info.service';
import { ShowService, type ShowsProgressOverviewMap } from './show.service';
import { ConfigService } from '@services/config.service';
import { queryKeys } from '@shared/query-keys';
import { makeCompact, makeShow } from '@shared/mocks/mockProgress';
import { Filter, Sort } from '@type/Enum';
import { FilterCategory } from '@type/Config';
import type { ShowHidden, ShowWatched } from '@type/Trakt';

describe('InfoService', () => {
  async function setup(): Promise<{
    service: InfoService;
    showService: ShowService;
    configService: ConfigService;
    queryClient: QueryClient;
  }> {
    const queryClient = new QueryClient();
    await TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
      ],
    }).compileComponents();
    return {
      service: TestBed.inject(InfoService),
      showService: TestBed.inject(ShowService),
      configService: TestBed.inject(ConfigService),
      queryClient,
    };
  }

  function setConfig(
    configService: ConfigService,
    overrides: { filters?: boolean; sort?: string } = {},
  ): void {
    const config = configService.config.s();
    config.filters = [
      ...(overrides.filters
        ? [{ category: FilterCategory.HIDE, name: Filter.NO_NEW_EPISODES, value: true }]
        : []),
    ];
    config.sort = { ...config.sort, by: overrides.sort ?? Sort.LAST_WATCHED };
    config.sortOptions = [];
    configService.config.s.set({ ...config });
  }

  it('sorts by episode progress computed from overview completed/aired', async () => {
    const { service, showService, configService, queryClient } = await setup();
    setConfig(configService, { sort: Sort.EPISODE_PROGRESS });

    const showA = makeShow(1, 'AlmostDone');
    const showB = makeShow(2, 'JustStarted');
    queryClient.setQueryData<ShowWatched[]>(queryKeys.showsWatched(), [
      { show: showA } as ShowWatched,
      { show: showB } as ShowWatched,
    ]);
    queryClient.setQueryData<ShowHidden[]>(queryKeys.showsHidden(), []);
    showService.favorites.s.set([]);
    queryClient.setQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview(), {
      [String(showA.ids.trakt)]: makeCompact(10, 9),
      [String(showB.ids.trakt)]: makeCompact(10, 1),
    });

    const showInfos = service.getShowsFilteredAndSorted()();
    expect(showInfos.map((showInfo) => showInfo.show.ids.trakt)).toEqual([2, 1]);
  });
});
