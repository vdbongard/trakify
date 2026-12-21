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
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Router } from '@angular/router';
import {
  type CreateInfiniteQueryResult,
  type InfiniteData,
  injectInfiniteQuery,
} from '@tanstack/angular-query';
import { catchError, filter, from, of, switchMap, take } from 'rxjs';
import { noticeRefreshErrors } from '@helper/queryErrorNotice';
import { AuthService } from '@services/auth.service';
import type { ExecuteService } from '@services/execute.service';
import { QueryErrorNoticeService } from '@services/query-error-notice.service';
import { ErrorText } from '@shared/components/error-text/error-text.component';
import { InfiniteScrollComponent } from '@shared/components/infinite-scroll/infinite-scroll.component';
import { ShowsComponent } from '@shared/components/shows/shows.component';
import { SpinnerComponent } from '@shared/components/spinner/spinner.component';
import { queryKeys } from '@shared/query-keys';
import type { Chip, ShowWithMeta } from '@type/Chip';
import type { ShowInfo } from '@type/Show';
import type { Show } from '@type/trakt/show';
import type { ListService } from '../../../lists/data/list.service';
import { ShowDiscoveryApiService } from '../../data/show-discovery.api.service';
import type { ShowProgressCacheService } from '../../data/show-progress-cache.service';
import type { ShowService } from '../../data/show.service';
import { TmdbService } from '../../data/tmdb.service';
import { ShowsDiscoveryService } from '../../data/shows-discovery.service';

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
  private readonly discovery = inject(ShowsDiscoveryService);
  tmdbService = inject(TmdbService);
  router = inject(Router);
  authService = inject(AuthService);
  queryErrorNotice = inject(QueryErrorNoticeService);
  private readonly environmentInjector = inject(EnvironmentInjector);

  searchInput = viewChild.required<ElementRef<HTMLInputElement>>('searchInput');

  searchedShowsQuery = injectInfiniteQuery(() =>
    this.showDiscoveryApi.searchedShowsQueryOptions(this.q(), (searchTerm, page) =>
      this.discovery.searchForShow(searchTerm, page),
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

  shows = computed(() => this.showsWithMeta().map((showWithMeta) => showWithMeta.show));

  showsInfosWithoutTmdb = computed(() =>
    this.showsWithMeta().map((showWithMeta) => this.getShowInfo(showWithMeta)),
  );

  chips: Chip[] = [
    {
      name: 'Weekly',
      slug: 'watched',
      query: this.createDiscoveryShowsQuery(
        queryKeys.watchedShows(),
        () => !this.q() && (this.slug() === 'watched' || !this.slug()),
        (page) => this.discovery.fetchWatchedShows('weekly', page),
      ),
    },
    {
      name: 'Anticipated',
      slug: 'anticipated',
      query: this.createDiscoveryShowsQuery(
        queryKeys.anticipatedShows(),
        () => !this.q() && this.slug() === 'anticipated',
        (page) => this.discovery.fetchAnticipatedShows(page),
      ),
    },
    {
      name: 'Trending',
      slug: 'trending',
      query: this.createDiscoveryShowsQuery(
        queryKeys.trendingShows(),
        () => !this.q() && this.slug() === 'trending',
        (page) => this.discovery.fetchTrendingShows(page),
      ),
    },
    {
      name: 'Popular',
      slug: 'popular',
      query: this.createDiscoveryShowsQuery(
        queryKeys.popularShows(),
        () => !this.q() && this.slug() === 'popular',
        (page) => this.discovery.fetchPopularShows(page),
      ),
    },
    {
      name: 'Recommended',
      slug: 'recommended',
      query: this.createDiscoveryShowsQuery(
        queryKeys.recommendedShows(),
        () => !this.q() && this.slug() === 'recommended',
        (page) => this.discovery.fetchRecommendedShows(page),
      ),
    },
    {
      name: 'Played',
      slug: 'played',
      query: this.createDiscoveryShowsQuery(
        queryKeys.playedShows(),
        () => !this.q() && this.slug() === 'played',
        (page) => this.discovery.fetchPlayedShows('weekly', page),
      ),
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
