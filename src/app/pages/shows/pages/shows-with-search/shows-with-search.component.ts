import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  EnvironmentInjector,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { formatDate } from '@angular/common';
import { Router } from '@angular/router';
import { catchError, filter, from, of, switchMap, take } from 'rxjs';
import type { ListService } from '../../../lists/data/list.service';
import { TmdbService } from '../../data/tmdb.service';
import type { ShowService } from '../../data/show.service';
import type { ShowProgressCacheService } from '../../data/show-progress-cache.service';
import { ShowDiscoveryApiService } from '../../data/show-discovery.api.service';
import type { ExecuteService } from '@services/execute.service';
import type { ShowInfo } from '@type/Show';
import { Chip, ShowMeta, ShowWithMeta } from '@type/Chip';
import { Period } from '@type/trakt/common';
import {
  AnticipatedShow,
  RecommendedShow,
  ShowWatchedOrPlayedAll,
  TrendingShow,
} from '@type/trakt/discovery';
import { Show } from '@type/trakt/show';
import { AuthService } from '@services/auth.service';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatChipsModule } from '@angular/material/chips';
import { ShowsComponent } from '@shared/components/shows/shows.component';
import { ConfigService } from '@services/config.service';
import {
  type CreateInfiniteQueryResult,
  type InfiniteData,
  injectInfiniteQuery,
} from '@tanstack/angular-query';
import { SpinnerComponent } from '@shared/components/spinner/spinner.component';
import { InfiniteScrollComponent } from '@shared/components/infinite-scroll/infinite-scroll.component';
import { ErrorText } from '@shared/components/error-text/error-text.component';
import { QueryErrorNoticeService } from '@services/query-error-notice.service';
import { noticeRefreshErrors } from '@helper/queryErrorNotice';
import { queryKeys } from '@shared/query-keys';
import { SHOWS_PAGE_SIZE } from '@constants';

@Component({
  selector: 't-add-show',
  imports: [
    MatFormFieldModule,
    MatInputModule,
    MatChipsModule,
    ShowsComponent,
    SpinnerComponent,
    InfiniteScrollComponent,
    ErrorText,
  ],
  templateUrl: './shows-with-search.component.html',
  styleUrl: './shows-with-search.component.scss',
  providers: [QueryErrorNoticeService],
})
export default class ShowsWithSearchComponent {
  slug = input<string>('watched');
  q = input<string>();

  showDiscoveryApi = inject(ShowDiscoveryApiService);
  tmdbService = inject(TmdbService);
  router = inject(Router);
  authService = inject(AuthService);
  configService = inject(ConfigService);
  queryErrorNotice = inject(QueryErrorNoticeService);
  private readonly environmentInjector = inject(EnvironmentInjector);

  searchInput = viewChild.required<ElementRef<HTMLInputElement>>('searchInput');

  searchedShowsQuery = injectInfiniteQuery(() =>
    this.showDiscoveryApi.searchedShowsQueryOptions(this.q(), (searchTerm, page) =>
      this.searchForShow(searchTerm, page),
    ),
  );

  private readonly authenticatedServices = toSignal(
    toObservable(this.authService.isLoggedIn).pipe(
      filter(Boolean),
      take(1),
      switchMap(() => from(this.loadAuthenticatedServices()).pipe(catchError(() => of(null)))),
    ),
    { initialValue: null },
  );

  showsQuery = computed<CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>>>(() => {
    if (this.q()) return this.searchedShowsQuery;
    const chip = this.chips.find((chip) => chip.slug === this.slug());
    return chip?.query ?? this.chips[0].query;
  });

  showsWithMeta = computed(() => this.showsQuery().data()?.pages.flat() ?? []);
  isShowsQueryPending = computed(() => this.showsQuery().isPending());
  showsQueryError = computed(() => this.showsQuery().error());
  hasShowsQueryData = computed(() => this.showsQuery().data() !== undefined);

  shows = computed(() => {
    return this.showsWithMeta().map((showWithMeta) => showWithMeta.show);
  });

  showsInfosWithoutTmdb = computed(() => {
    return this.showsWithMeta().map((s) => this.getShowInfo(s));
  });

  chips: Chip[] = [
    {
      name: 'Weekly',
      slug: 'watched',
      query: this.getWatchedShowsQuery('weekly'),
    },
    {
      name: 'Anticipated',
      slug: 'anticipated',
      query: this.getAnticipatedShowsQuery(),
    },
    {
      name: 'Trending',
      slug: 'trending',
      query: this.getTrendingShowsQuery(),
    },
    {
      name: 'Popular',
      slug: 'popular',
      query: this.getPopularShowsQuery(),
    },
    {
      name: 'Recommended',
      slug: 'recommended',
      query: this.getRecommendedShowsQuery(),
    },
    {
      name: 'Played',
      slug: 'played',
      query: this.getPlayedShowsQuery('weekly'),
    },
  ];

  tmdbShowQueries = this.tmdbService.getTmdbShowQueries(this.shows);

  showInfos = this.tmdbService.getShowsInfosWithTmdb(
    this.tmdbShowQueries,
    this.showsInfosWithoutTmdb,
  );

  private readonly refreshErrorNotice = effect(() => {
    if (!this.hasShowsQueryData()) return;
    noticeRefreshErrors(this.queryErrorNotice, [this.showsQueryError()], () =>
      this.retryShowsQuery(),
    );
  });

  constructor() {
    const navigation = this.router.currentNavigation();
    const shouldFocusSearch =
      navigation?.trigger === 'imperative' && navigation.extras.info === 'focusSearch';

    afterNextRender(() => {
      if (shouldFocusSearch) {
        this.searchInput().nativeElement.focus();
      }
    });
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

  getWatchedShowsQuery(period: Period): CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>> {
    return this.createDiscoveryShowsQuery(
      queryKeys.watchedShows(),
      () => !this.q() && (this.slug() === 'watched' || !this.slug()),
      (page) => this.fetchWatchedShows(period, page),
    );
  }

  async fetchWatchedShows(period: Period, page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showDiscoveryApi.fetchWatchedShows(period, page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ ...show, meta: this.getWatchedShowMeta(show) }));
  }

  getWatchedShowMeta(show: ShowWatchedOrPlayedAll): ShowMeta[] {
    if (show.watcher_count === null) return [];
    return [{ name: `${this.formatNumber(show.watcher_count)} watched` }];
  }

  getAnticipatedShowsQuery(): CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>> {
    return this.createDiscoveryShowsQuery(
      queryKeys.anticipatedShows(),
      () => !this.q() && this.slug() === 'anticipated',
      (page) => this.fetchAnticipatedShows(page),
    );
  }

  async fetchAnticipatedShows(page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showDiscoveryApi.fetchAnticipatedShows(page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ ...show, meta: this.getAnticipatedShowMeta(show) }));
  }

  getAnticipatedShowMeta(show: AnticipatedShow): ShowMeta[] {
    const listCount = this.formatNumber(show.list_count);
    const firstAired = this.formatDate(show.show.first_aired);
    return [{ name: `${listCount} lists • ${firstAired}` }];
  }

  getTrendingShowsQuery(): CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>> {
    return this.createDiscoveryShowsQuery(
      queryKeys.trendingShows(),
      () => !this.q() && this.slug() === 'trending',
      (page) => this.fetchTrendingShows(page),
    );
  }

  async fetchTrendingShows(page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showDiscoveryApi.fetchTrendingShows(page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ ...show, meta: this.getTrendingShowMeta(show) }));
  }

  getTrendingShowMeta(show: TrendingShow): ShowMeta[] {
    return [{ name: `${this.formatNumber(show.watchers)} watchers` }];
  }

  getPopularShowsQuery(): CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>> {
    return this.createDiscoveryShowsQuery(
      queryKeys.popularShows(),
      () => !this.q() && this.slug() === 'popular',
      (page) => this.fetchPopularShows(page),
    );
  }

  async fetchPopularShows(page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showDiscoveryApi.fetchPopularShows(page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ show, meta: [] }));
  }

  getRecommendedShowsQuery(): CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>> {
    return this.createDiscoveryShowsQuery(
      queryKeys.recommendedShows(),
      () => !this.q() && this.slug() === 'recommended',
      (page) => this.fetchRecommendedShows(page),
    );
  }

  async fetchRecommendedShows(page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showDiscoveryApi.fetchRecommendedShows(page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ ...show, meta: this.getRecommendedShowMeta(show) }));
  }

  getRecommendedShowMeta(show: RecommendedShow): ShowMeta[] {
    return [{ name: `Score ${show.user_count}` }];
  }

  getPlayedShowsQuery(period: Period): CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>> {
    return this.createDiscoveryShowsQuery(
      queryKeys.playedShows(),
      () => !this.q() && this.slug() === 'played',
      (page) => this.fetchPlayedShows(period, page),
    );
  }

  async fetchPlayedShows(period: Period, page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showDiscoveryApi.fetchPlayedShows(period, page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ ...show, meta: this.getPlayedShowMeta(show) }));
  }

  getPlayedShowMeta(show: ShowWatchedOrPlayedAll): ShowMeta[] {
    if (show.play_count === null) return [];
    return [{ name: `${this.formatNumber(show.play_count)} played` }];
  }

  searchForShow(searchValue: string, page = 1): Promise<ShowWithMeta[]> {
    return this.showDiscoveryApi.fetchSearchForShows(searchValue, page, SHOWS_PAGE_SIZE);
  }

  getShowInfo(showWithMeta: ShowWithMeta): ShowInfo {
    const services = this.authenticatedServices();
    const showsProgress = services?.showProgressCache.showsProgressOverview();
    const showsWatched = services?.showService.showsWatchedTranslated();
    const show = showWithMeta.show;
    return {
      show,
      showMeta: showWithMeta?.meta,
      showProgress: show && showsProgress ? showsProgress[show.ids.trakt] : undefined,
      showWatched: showsWatched?.find(
        (showWatched) => showWatched.show.ids.trakt === show?.ids.trakt,
      ),
      isWatchlist: show && services ? services.listService.isWatchlistItem(show) : undefined,
      tmdbShow: showWithMeta?.tmdbShow,
    };
  }

  addToWatchlist(show: Show): void {
    void this.authenticatedServices()?.executeService.addToWatchlist(show);
  }

  removeFromWatchlist(show: Show): void {
    void this.authenticatedServices()?.executeService.removeFromWatchlist(show);
  }

  searchSubmitted(event: SubmitEvent): void {
    event.preventDefault?.();
    const target = event.target as HTMLElement;
    const input = target.querySelector('input[type="search"]') as HTMLInputElement | undefined;
    input?.blur();

    const searchValue = input?.value;

    this.router.navigate([], { queryParams: searchValue ? { q: searchValue } : undefined });
  }

  changeShowsSelection(chip: Chip): void {
    this.router.navigate([], {
      queryParamsHandling: 'merge',
      queryParams: { slug: chip.slug },
    });
  }

  formatNumber(value: number): string {
    const language = this.configService.config.signal().language;
    return new Intl.NumberFormat(language, { maximumFractionDigits: 0 }).format(value);
  }

  formatDate(date?: string | null): string {
    if (!date) return '';
    return formatDate(date, 'd. MMM. yyyy', 'en-US');
  }

  private async loadAuthenticatedServices(): Promise<{
    showService: ShowService;
    showProgressCache: ShowProgressCacheService;
    listService: ListService;
    executeService: ExecuteService;
  }> {
    const [showModule, showProgressCacheModule, listModule, executeModule] = await Promise.all([
      import('../../data/show.service'),
      import('../../data/show-progress-cache.service'),
      import('../../../lists/data/list.service'),
      import('@services/execute.service'),
    ]);
    return {
      showService: this.environmentInjector.get(showModule.ShowService),
      showProgressCache: this.environmentInjector.get(
        showProgressCacheModule.ShowProgressCacheService,
      ),
      listService: this.environmentInjector.get(listModule.ListService),
      executeService: this.environmentInjector.get(executeModule.ExecuteService),
    };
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
