import { TestBed } from '@angular/core/testing';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { InfoService } from './info.service';
import { ShowService } from '@core/data/shows/show.service';
import type { ShowsProgressOverviewMap } from '@type/ShowProgress';
import { ConfigService } from '@core/config/config.service';
import { queryKeys } from '@core/query/query-keys';
import { makeCompact, makeShow } from '@shared/mocks/mockProgress';
import { Filter, Sort } from '@type/Enum';
import { FilterCategory } from '@type/Config';
import type { EpisodeFull } from '@type/trakt/episode';
import type { ShowHidden, ShowWatched } from '@type/trakt/show';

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
    const config = configService.config.signal();
    config.filters = [
      ...(overrides.filters
        ? [{ category: FilterCategory.HIDE, name: Filter.NO_NEW_EPISODES, value: true }]
        : []),
    ];
    config.sort = { ...config.sort, by: overrides.sort ?? Sort.LAST_WATCHED };
    config.sortOptions = [];
    configService.config.signal.set({ ...config });
  }

  it('should be created', async () => {
    const { service } = await setup();
    expect(service).toBeTruthy();
  });

  it('builds show info from the persisted progress overview query', async () => {
    const { service, showService, queryClient } = await setup();
    const show = makeShow(1, 'Alpha');
    queryClient.setQueryData<ShowWatched[]>(queryKeys.showsWatched(), [{ show } as ShowWatched]);
    queryClient.setQueryData<ShowHidden[]>(queryKeys.showsHidden(), []);
    showService.favorites.signal.set([]);
    queryClient.setQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview(), {
      [String(show.ids.trakt)]: makeCompact(10, 4),
    });

    const showInfos = service.getShowsFilteredAndSorted()();
    expect(showInfos).toHaveLength(1);
    expect(showInfos[0]?.showProgress?.aired).toBe(10);
    expect(showInfos[0]?.showProgress?.completed).toBe(4);
  });

  it('hides no-new-episodes shows based on overview aired/completed', async () => {
    const { service, showService, configService, queryClient } = await setup();
    setConfig(configService, { filters: true });

    const showA = makeShow(1, 'NoMore');
    const showB = makeShow(2, 'HasNew');
    queryClient.setQueryData<ShowWatched[]>(queryKeys.showsWatched(), [
      { show: showA } as ShowWatched,
      { show: showB } as ShowWatched,
    ]);
    queryClient.setQueryData<ShowHidden[]>(queryKeys.showsHidden(), []);
    showService.favorites.signal.set([]);
    queryClient.setQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview(), {
      [String(showA.ids.trakt)]: makeCompact(5, 5),
      [String(showB.ids.trakt)]: makeCompact(5, 2),
    });

    const showInfos = service.getShowsFilteredAndSorted()();
    expect(showInfos.map((showInfo) => showInfo.show.ids.trakt)).toEqual([2]);
  });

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
    showService.favorites.signal.set([]);
    queryClient.setQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview(), {
      [String(showA.ids.trakt)]: makeCompact(10, 9),
      [String(showB.ids.trakt)]: makeCompact(10, 1),
    });

    const showInfos = service.getShowsFilteredAndSorted()();
    expect(showInfos.map((showInfo) => showInfo.show.ids.trakt)).toEqual([2, 1]);
  });

  it('resolves the next-episode line from cached episode detail in QueryClient', async () => {
    const { service, showService, queryClient, configService } = await setup();
    setConfig(configService);

    const show = makeShow(1, 'Alpha');
    const episodeFull = {
      ids: { trakt: 21, tmdb: 21, tvdb: 21, tvrage: 21, imdb: 'tt21' },
      season: 2,
      number: 1,
      title: 'Next One',
      first_aired: '2026-01-01T00:00:00.000Z',
    } as EpisodeFull;
    queryClient.setQueryData<ShowWatched[]>(queryKeys.showsWatched(), [{ show } as ShowWatched]);
    queryClient.setQueryData<ShowHidden[]>(queryKeys.showsHidden(), []);
    showService.favorites.signal.set([]);
    queryClient.setQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview(), {
      [String(show.ids.trakt)]: {
        ...makeCompact(12, 3),
        next_episode: {
          ids: { trakt: 21, tmdb: 21 },
          season: 2,
          number: 1,
          title: 'Next One',
        },
      },
    });
    queryClient.setQueryData(queryKeys.episode(show.ids.trakt, 2, 1), episodeFull);
    TestBed.tick();

    const showInfos = service.getShowsFilteredAndSorted()();
    expect(showInfos[0]?.nextEpisode?.first_aired).toBe('2026-01-01T00:00:00.000Z');
  });

  it('sorts by newest episode falling back to overview next_episode when no detail is cached', async () => {
    const { service, showService, configService, queryClient } = await setup();
    setConfig(configService, { sort: Sort.NEWEST_EPISODE });

    const olderShow = makeShow(1, 'Older');
    const newerShow = makeShow(2, 'Newer');
    queryClient.setQueryData<ShowWatched[]>(queryKeys.showsWatched(), [
      { show: olderShow } as ShowWatched,
      { show: newerShow } as ShowWatched,
    ]);
    queryClient.setQueryData<ShowHidden[]>(queryKeys.showsHidden(), []);
    showService.favorites.signal.set([]);
    queryClient.setQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview(), {
      [String(olderShow.ids.trakt)]: {
        ...makeCompact(10, 1),
        next_episode: {
          ids: { trakt: 11, tmdb: 11 },
          season: 1,
          number: 2,
          title: 'Earlier Ep',
          first_aired: '2025-01-01T00:00:00.000Z',
        },
      },
      [String(newerShow.ids.trakt)]: {
        ...makeCompact(10, 1),
        next_episode: {
          ids: { trakt: 22, tmdb: 22 },
          season: 1,
          number: 2,
          title: 'Later Ep',
          first_aired: '2026-06-01T00:00:00.000Z',
        },
      },
    });
    TestBed.tick();

    const showInfos = service.getShowsFilteredAndSorted()();
    expect(showInfos.map((info) => info.show.ids.trakt)).toEqual([2, 1]);
  });

  it('passes the overview air date to the next-episode line when no detail is stored', async () => {
    const { service, showService, configService, queryClient } = await setup();
    setConfig(configService);

    const show = makeShow(1, 'Alpha');
    queryClient.setQueryData<ShowWatched[]>(queryKeys.showsWatched(), [{ show } as ShowWatched]);
    queryClient.setQueryData<ShowHidden[]>(queryKeys.showsHidden(), []);
    showService.favorites.signal.set([]);
    queryClient.setQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview(), {
      [String(show.ids.trakt)]: {
        ...makeCompact(12, 3),
        next_episode: {
          ids: { trakt: 21, tmdb: 21 },
          season: 2,
          number: 1,
          title: 'Next One',
          first_aired: '2026-06-26T20:00:00.000Z',
        },
      },
    });
    TestBed.tick();

    const showInfos = service.getShowsFilteredAndSorted()();
    expect(showInfos[0]?.nextEpisode?.first_aired).toBe('2026-06-26T20:00:00.000Z');
  });
});
