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
import { catchError, filter, from, of, switchMap, take } from 'rxjs';
import { noticeRefreshErrors } from '@helper/queryErrorNotice';
import { AuthService } from '@services/auth.service';
import { QueryErrorNoticeService } from '@services/query-error-notice.service';
import { ErrorText } from '@shared/components/error-text/error-text.component';
import { InfiniteScrollComponent } from '@shared/components/infinite-scroll/infinite-scroll.component';
import { ShowsComponent } from '@shared/components/shows/shows.component';
import type { ShowListDisplayOptions } from '@shared/components/shows/show-list.context';
import { SpinnerComponent } from '@shared/components/spinner/spinner.component';
import type { Chip, ShowWithMeta } from '@type/Chip';
import type { ShowInfo } from '@type/Show';
import type { Show } from '@type/trakt/show';
import { TmdbService } from '../../data/tmdb.service';
import { ShowsDiscoveryQueriesService } from './shows-discovery-queries.service';
import { buildDiscoveryShowInfo, loadAuthenticatedShowServices } from './shows-with-search.helpers';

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
  providers: [QueryErrorNoticeService, ShowsDiscoveryQueriesService],
})
export default class ShowsWithSearchComponent {
  slug = input<string>('watched');
  q = input<string>();

  private readonly tmdbService = inject(TmdbService);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly queryErrorNotice = inject(QueryErrorNoticeService);
  private readonly environmentInjector = inject(EnvironmentInjector);
  private readonly queries = inject(ShowsDiscoveryQueriesService);

  searchInput = viewChild.required<ElementRef<HTMLInputElement>>('searchInput');

  private readonly authenticatedServices = toSignal(
    toObservable(this.authService.isLoggedIn).pipe(
      filter(Boolean),
      take(1),
      switchMap(() =>
        from(loadAuthenticatedShowServices(this.environmentInjector)).pipe(
          catchError(() => of(null)),
        ),
      ),
    ),
    { initialValue: null },
  );

  showsInfosWithoutTmdb = computed(() =>
    this.queries.showsWithMeta().map((showWithMeta) => this.getShowInfo(showWithMeta)),
  );

  searchedShowsQuery = this.queries.searchedShowsQuery;
  showsQuery = this.queries.showsQuery;
  isShowsQueryPending = this.queries.isShowsQueryPending;
  showsQueryError = this.queries.showsQueryError;
  hasShowsQueryData = this.queries.hasShowsQueryData;
  shows = this.queries.shows;
  chips = this.queries.chips;

  tmdbShowQueries = this.tmdbService.getTmdbShowQueries(this.shows);

  showInfos = this.tmdbService.getShowsInfosWithTmdb(
    this.tmdbShowQueries,
    this.showsInfosWithoutTmdb,
  );

  protected readonly SHOW_LIST_DISPLAY: ShowListDisplayOptions = {
    year: true,
    episodesCount: true,
    addButtons: true,
  };

  readonly refreshErrorNotice = effect(() => {
    if (!this.hasShowsQueryData()) return;
    noticeRefreshErrors(this.queryErrorNotice, [this.showsQueryError()], () =>
      this.retryShowsQuery(),
    );
  });

  constructor() {
    this.queries.connect({ slug: this.slug, q: this.q });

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
    this.queries.retryShowsQuery();
  }

  loadNextPage(): void {
    this.queries.loadNextPage();
  }

  getShowInfo(showWithMeta: ShowWithMeta): ShowInfo {
    return buildDiscoveryShowInfo(showWithMeta, this.authenticatedServices());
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
}
