import { computed, inject, Injectable, signal } from '@angular/core';
import {
  type CreateInfiniteQueryResult,
  type InfiniteData,
  injectInfiniteQuery,
} from '@tanstack/angular-query';
import { dedupeByKey } from '@core/utils/dedupe-by-key';
import { queryKeys } from '@core/query/query-keys';
import type { Chip, ShowWithMeta } from '@type/Chip';
import { ShowDiscoveryApiService } from '@core/data/shows/show-discovery.api.service';
import { ShowsDiscoveryService } from '@core/data/shows/shows-discovery.service';
import type { ShowsDiscoveryInputs } from './shows-with-search.helpers';

@Injectable()
export class ShowsDiscoveryQueriesService {
  private readonly showDiscoveryApi = inject(ShowDiscoveryApiService);
  private readonly discovery = inject(ShowsDiscoveryService);

  readonly searchedShowsQuery = injectInfiniteQuery(() =>
    this.showDiscoveryApi.searchedShowsQueryOptions(this.inputs()?.q(), (searchTerm, page) =>
      this.discovery.searchForShow(searchTerm, page),
    ),
  );

  private readonly inputs = signal<ShowsDiscoveryInputs | undefined>(undefined);

  readonly showsQuery = computed<CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>>>(() => {
    if (this.inputs()?.q()) return this.searchedShowsQuery;
    const slug = this.inputs()?.slug();
    const chip = this.chips.find((item) => item.slug === slug);
    return chip?.query ?? this.chips[0].query;
  });

  readonly showsWithMeta = computed(() =>
    dedupeByKey(
      this.showsQuery().data()?.pages.flat() ?? [],
      (showWithMeta) => showWithMeta.show.ids.trakt,
    ),
  );
  readonly isShowsQueryPending = computed(() => this.showsQuery().isPending());
  readonly showsQueryError = computed(() => this.showsQuery().error());
  readonly hasShowsQueryData = computed(() => this.showsQuery().data() !== undefined);
  readonly shows = computed(() => this.showsWithMeta().map((showWithMeta) => showWithMeta.show));

  readonly chips: Chip[] = [
    {
      name: 'Weekly',
      slug: 'watched',
      query: injectInfiniteQuery(() =>
        this.discovery.watchedShowsQueryOptions(
          !this.inputs()?.q() && (this.inputs()?.slug() === 'watched' || !this.inputs()?.slug()),
        ),
      ),
    },
    {
      name: 'Anticipated',
      slug: 'anticipated',
      query: this.createDiscoveryShowsQuery(
        queryKeys.anticipatedShows(),
        () => !this.inputs()?.q() && this.inputs()?.slug() === 'anticipated',
        (page) => this.discovery.fetchAnticipatedShows(page),
      ),
    },
    {
      name: 'Trending',
      slug: 'trending',
      query: this.createDiscoveryShowsQuery(
        queryKeys.trendingShows(),
        () => !this.inputs()?.q() && this.inputs()?.slug() === 'trending',
        (page) => this.discovery.fetchTrendingShows(page),
      ),
    },
    {
      name: 'Popular',
      slug: 'popular',
      query: this.createDiscoveryShowsQuery(
        queryKeys.popularShows(),
        () => !this.inputs()?.q() && this.inputs()?.slug() === 'popular',
        (page) => this.discovery.fetchPopularShows(page),
      ),
    },
    {
      name: 'Recommended',
      slug: 'recommended',
      query: this.createDiscoveryShowsQuery(
        queryKeys.recommendedShows(),
        () => !this.inputs()?.q() && this.inputs()?.slug() === 'recommended',
        (page) => this.discovery.fetchRecommendedShows(page),
      ),
    },
    {
      name: 'Played',
      slug: 'played',
      query: this.createDiscoveryShowsQuery(
        queryKeys.playedShows(),
        () => !this.inputs()?.q() && this.inputs()?.slug() === 'played',
        (page) => this.discovery.fetchPlayedShows('weekly', page),
      ),
    },
  ];

  connect(inputs: ShowsDiscoveryInputs): void {
    this.inputs.set(inputs);
  }

  retryShowsQuery(): void {
    const query = this.showsQuery();
    if (query.isFetchNextPageError()) {
      void query.fetchNextPage();
    } else {
      void query.refetch();
    }
  }

  loadNextPage(): void {
    void this.showsQuery().fetchNextPage();
  }

  private createDiscoveryShowsQuery(
    queryKey: readonly string[],
    enabled: () => boolean,
    fetchPage: (page: number) => Promise<ShowWithMeta[]>,
  ): CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>> {
    return injectInfiniteQuery(() =>
      this.showDiscoveryApi.discoveryShowsQueryOptions(queryKey, enabled(), fetchPage),
    );
  }
}
