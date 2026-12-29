import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  Signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { TmdbService } from '../../data/tmdb.service';
import { ShowService } from '../../data/show.service';
import type { ShowInfo } from '@type/Show';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { FormsModule } from '@angular/forms';
import { ShowsComponent } from '@shared/components/shows/shows.component';
import { SpinnerComponent } from '@shared/components/spinner/spinner.component';
import { InfiniteScrollComponent } from '@shared/components/infinite-scroll/infinite-scroll.component';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { SyncService } from '@services/sync.service';
import { dedupeByKey } from '@helper/dedupeByKey';
import { createRoutePagedSlice } from '@services/create-route-paged-slice';
import { matchShowSlug } from '@helper/getShowSlug';
import { ViewTransitionService } from '@services/view-transition.service';
import { Show } from '@type/trakt/show';

@Component({
  selector: 't-search',
  imports: [
    MatFormFieldModule,
    MatInputModule,
    FormsModule,
    ShowsComponent,
    SpinnerComponent,
    InfiniteScrollComponent,
  ],
  templateUrl: './search.component.html',
  styleUrl: './search.component.scss',
})
export default class SearchComponent {
  q = input<string>();

  private readonly showService = inject(ShowService);
  private readonly tmdbService = inject(TmdbService);
  private readonly router = inject(Router);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });
  private readonly syncService = inject(SyncService);
  private readonly viewTransition = inject(ViewTransitionService);

  searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  searchValue = linkedSignal(() => this.q());
  normalizedQuery = computed(() => this.q()?.trim() ?? '');

  searchedShows = computed<Show[]>(() => {
    const query = this.normalizedQuery();
    const shows = query
      ? this.showService.searchForAddedShows(query)
      : this.showService.showsTranslated();
    return dedupeByKey(shows, (show) => show.ids.trakt);
  });

  isPending = computed(
    () =>
      this.searchedShows().length === 0 &&
      ((this.queryPersistence?.isRestoring() ?? false) ||
        this.syncService.isSyncingTarget('progress') ||
        this.syncService.isSyncingTarget('watchlist')),
  );

  showsInfosWithoutTmdb: Signal<ShowInfo[]> = computed(() =>
    this.pagedShows.items().map((show) => ({ show })),
  );

  pagedShows = createRoutePagedSlice(this.searchedShows, {
    resetOn: () => this.normalizedQuery(),
    ensureVisible: matchShowSlug(this.viewTransition.returningShowSlug(), (show) => show),
  });

  tmdbShowQueries = this.tmdbService.getTmdbShowQueries(this.pagedShows.items);

  showsInfos = this.tmdbService.getShowsInfosWithTmdb(
    this.tmdbShowQueries,
    this.showsInfosWithoutTmdb,
  );

  constructor() {
    afterNextRender(() => {
      this.searchInput()?.nativeElement.focus?.();
    });
  }

  searchByNavigating(): void {
    this.router.navigate([], {
      queryParams: { q: this.searchValue() || null },
      replaceUrl: true,
    });
  }
}
