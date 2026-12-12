import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { formatDate } from '@angular/common';
import { Router } from '@angular/router';
import { ListService } from '../../../lists/data/list.service';
import { TmdbService } from '../../data/tmdb.service';
import { ShowService } from '../../data/show.service';
import { ExecuteService } from '@services/execute.service';
import type { ShowInfo } from '@type/Show';
import { Chip, ShowMeta, ShowWithMeta } from '@type/Chip';
import {
  AnticipatedShow,
  Period,
  RecommendedShow,
  ShowWatchedOrPlayedAll,
  TrendingShow,
} from '@type/Trakt';
import { AuthService } from '@services/auth.service';
import { FormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatChipsModule } from '@angular/material/chips';
import { MatButtonModule } from '@angular/material/button';
import { A11yModule } from '@angular/cdk/a11y';
import { ShowsComponent } from '@shared/components/shows/shows.component';
import { ConfigService } from '@services/config.service';
import {
  type CreateInfiniteQueryResult,
  type InfiniteData,
  injectInfiniteQuery,
} from '@tanstack/angular-query';
import { SpinnerComponent } from '@shared/components/spinner/spinner.component';
import { ErrorText } from '@shared/components/error-text/error-text.component';
import { QueryErrorNoticeService } from '@services/query-error-notice.service';
import { noticeRefreshErrors } from '@helper/queryErrorNotice';
import { SHOWS_PAGE_SIZE } from '@constants';

const getNextShowPageParam = (
  lastPage: ShowWithMeta[],
  _allPages: ShowWithMeta[][],
  lastPageParam: number,
): number | undefined => (lastPage.length === SHOWS_PAGE_SIZE ? lastPageParam + 1 : undefined);

@Component({
  selector: 't-add-show',
  imports: [
    FormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatChipsModule,
    MatButtonModule,
    A11yModule,
    ShowsComponent,
    SpinnerComponent,
    ErrorText,
  ],
  templateUrl: './shows-with-search.component.html',
  styleUrl: './shows-with-search.component.scss',
  providers: [QueryErrorNoticeService],
})
export default class ShowsWithSearchComponent {
  showService = inject(ShowService);
  tmdbService = inject(TmdbService);
  router = inject(Router);
  listService = inject(ListService);
  executeService = inject(ExecuteService);
  authService = inject(AuthService);
  configService = inject(ConfigService);
  queryErrorNotice = inject(QueryErrorNoticeService);

  searchInput = viewChild.required<ElementRef<HTMLInputElement>>('searchInput');
  pageSentinel = viewChild<ElementRef<HTMLElement>>('pageSentinel');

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

  slug = input<string>('watched');
  q = input<string>();

  readonly observePageSentinel = effect((onCleanup) => {
    this.q();
    this.showsQuery();
    const sentinel = this.pageSentinel()?.nativeElement;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) this.loadNextPage();
      },
      { rootMargin: '0px 0px 200px 0px' },
    );
    observer.observe(sentinel);
    onCleanup(() => observer.disconnect());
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

  showsQuery = computed<CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>>>(() => {
    if (this.q()) return this.searchedShowsQuery;
    const chip = this.chips.find((chip) => chip.slug === this.slug());
    return chip?.query ?? this.chips[0].query;
  });

  showsWithMeta = computed(() => this.showsQuery().data()?.pages.flat() ?? []);

  isShowsQueryPending = computed(() => this.showsQuery().isPending());

  showsQueryError = computed(() => this.showsQuery().error());

  hasShowsQueryData = computed(() => this.showsQuery().data() !== undefined);

  private readonly refreshErrorNotice = effect(() => {
    if (!this.hasShowsQueryData()) return;
    noticeRefreshErrors(this.queryErrorNotice, [this.showsQueryError()], () =>
      this.retryShowsQuery(),
    );
  });

  retryShowsQuery(): void {
    const query = this.showsQuery();
    if (query.isFetchNextPageError()) {
      void query.fetchNextPage();
    } else {
      void query.refetch();
    }
  }

  shows = computed(() => {
    return this.showsWithMeta().map((showWithMeta) => showWithMeta.show);
  });

  tmdbShowQueries = this.tmdbService.getTmdbShowQueries(this.shows);

  showsInfosWithoutTmdb = computed(() => {
    return this.showsWithMeta().map((s) => this.getShowInfo(s));
  });

  showInfos = this.tmdbService.getShowsInfosWithTmdb(
    this.tmdbShowQueries,
    this.showsInfosWithoutTmdb,
  );

  searchedShowsQuery = injectInfiniteQuery(() => {
    const searchTerm = this.q();
    return {
      enabled: !!searchTerm,
      queryKey: ['searchedShows', searchTerm],
      queryFn: ({ pageParam }): Promise<ShowWithMeta[]> =>
        this.searchForShow(searchTerm!, pageParam),
      initialPageParam: 1,
      getNextPageParam: getNextShowPageParam,
      retry: 0,
      staleTime: 5 * 60 * 1000,
    };
  });

  loadNextPage(): void {
    const query = this.showsQuery();
    if (query.hasNextPage() && !query.isFetching()) {
      void query.fetchNextPage();
    }
  }

  private createDiscoveryShowsQuery(
    queryKey: readonly string[],
    enabled: () => boolean,
    fetchPage: (page: number) => Promise<ShowWithMeta[]>,
  ): CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>> {
    return injectInfiniteQuery(() => ({
      enabled: enabled(),
      queryKey,
      queryFn: ({ pageParam }): Promise<ShowWithMeta[]> => fetchPage(pageParam),
      initialPageParam: 1,
      getNextPageParam: getNextShowPageParam,
    }));
  }

  getWatchedShowsQuery(period: Period): CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>> {
    return this.createDiscoveryShowsQuery(
      ['watchedShows'],
      () => !this.q() && (this.slug() === 'watched' || !this.slug()),
      (page) => this.fetchWatchedShows(period, page),
    );
  }

  async fetchWatchedShows(period: Period, page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showService.fetchWatchedShows(period, page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ ...show, meta: this.getWatchedShowMeta(show) }));
  }

  getWatchedShowMeta(show: ShowWatchedOrPlayedAll): ShowMeta[] {
    if (show.watcher_count === null) return [];
    return [{ name: `${this.formatNumber(show.watcher_count)} watched` }];
  }

  getAnticipatedShowsQuery(): CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>> {
    return this.createDiscoveryShowsQuery(
      ['anticipatedShows'],
      () => !this.q() && this.slug() === 'anticipated',
      (page) => this.fetchAnticipatedShows(page),
    );
  }

  async fetchAnticipatedShows(page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showService.fetchAnticipatedShows(page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ ...show, meta: this.getAnticipatedShowMeta(show) }));
  }

  getAnticipatedShowMeta(show: AnticipatedShow): ShowMeta[] {
    const listCount = this.formatNumber(show.list_count);
    const firstAired = this.formatDate(show.show.first_aired);
    return [{ name: `${listCount} lists • ${firstAired}` }];
  }

  getTrendingShowsQuery(): CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>> {
    return this.createDiscoveryShowsQuery(
      ['trendingShows'],
      () => !this.q() && this.slug() === 'trending',
      (page) => this.fetchTrendingShows(page),
    );
  }

  async fetchTrendingShows(page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showService.fetchTrendingShows(page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ ...show, meta: this.getTrendingShowMeta(show) }));
  }

  getTrendingShowMeta(show: TrendingShow): ShowMeta[] {
    return [{ name: `${this.formatNumber(show.watchers)} watchers` }];
  }

  getPopularShowsQuery(): CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>> {
    return this.createDiscoveryShowsQuery(
      ['popularShows'],
      () => !this.q() && this.slug() === 'popular',
      (page) => this.fetchPopularShows(page),
    );
  }

  async fetchPopularShows(page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showService.fetchPopularShows(page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ show, meta: [] }));
  }

  getRecommendedShowsQuery(): CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>> {
    return this.createDiscoveryShowsQuery(
      ['recommendedShows'],
      () => !this.q() && this.slug() === 'recommended',
      (page) => this.fetchRecommendedShows(page),
    );
  }

  async fetchRecommendedShows(page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showService.fetchRecommendedShows(page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ ...show, meta: this.getRecommendedShowMeta(show) }));
  }

  getRecommendedShowMeta(show: RecommendedShow): ShowMeta[] {
    return [{ name: `Score ${show.user_count}` }];
  }

  getPlayedShowsQuery(period: Period): CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>> {
    return this.createDiscoveryShowsQuery(
      ['playedShows'],
      () => !this.q() && this.slug() === 'played',
      (page) => this.fetchPlayedShows(period, page),
    );
  }

  async fetchPlayedShows(period: Period, page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showService.fetchPlayedShows(period, page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ ...show, meta: this.getPlayedShowMeta(show) }));
  }

  getPlayedShowMeta(show: ShowWatchedOrPlayedAll): ShowMeta[] {
    if (show.play_count === null) return [];
    return [{ name: `${this.formatNumber(show.play_count)} played` }];
  }

  searchForShow(searchValue: string, page = 1): Promise<ShowWithMeta[]> {
    return this.showService.fetchSearchForShows(searchValue, page, SHOWS_PAGE_SIZE);
  }

  getShowInfo(showWithMeta: ShowWithMeta): ShowInfo {
    const showsProgress = this.showService.showsProgressOverview();
    const showsWatched = this.showService.showsWatchedTranslated();
    const show = showWithMeta.show;
    return {
      show,
      showMeta: showWithMeta?.meta,
      showProgress: show && showsProgress[show.ids.trakt],
      showWatched: showsWatched.find(
        (showWatched) => showWatched.show.ids.trakt === show?.ids.trakt,
      ),
      isWatchlist: show ? this.listService.isWatchlistItem(show) : false,
      tmdbShow: showWithMeta?.tmdbShow,
    };
  }

  searchSubmitted(event: SubmitEvent): void {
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
    const language = this.configService.config.s().language;
    return new Intl.NumberFormat(language, { maximumFractionDigits: 0 }).format(value);
  }

  formatDate(date?: string | null): string {
    if (!date) return '';
    return formatDate(date, 'd. MMM. yyyy', 'en-US');
  }
}
