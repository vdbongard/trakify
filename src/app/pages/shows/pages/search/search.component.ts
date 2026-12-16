import {
  afterNextRender,
  afterRenderEffect,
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
import { QueryPersistenceService } from '@services/query-persistence.service';
import { SyncService } from '@services/sync.service';
import { SHOWS_PAGE_SIZE } from '@constants';
import { dedupeByKey } from '@helper/dedupeByKey';
import { Show } from '@type/Trakt';

@Component({
  selector: 't-search',
  imports: [MatFormFieldModule, MatInputModule, FormsModule, ShowsComponent, SpinnerComponent],
  templateUrl: './search.component.html',
  styleUrl: './search.component.scss',
})
export default class SearchComponent {
  showService = inject(ShowService);
  tmdbService = inject(TmdbService);
  router = inject(Router);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });
  private readonly syncService = inject(SyncService);

  q = input<string>();

  searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  pageSentinel = viewChild<ElementRef<HTMLElement>>('pageSentinel');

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

  visibleCount = linkedSignal({
    source: () => this.normalizedQuery(),
    computation: () => SHOWS_PAGE_SIZE,
  });

  visibleShows = computed<Show[]>(() => this.searchedShows().slice(0, this.visibleCount()));

  hasMoreShows = computed(() => this.visibleShows().length < this.searchedShows().length);

  tmdbShowQueries = this.tmdbService.getTmdbShowQueries(this.visibleShows);

  showsInfosWithoutTmdb: Signal<ShowInfo[]> = computed(() =>
    this.visibleShows().map((show) => ({ show })),
  );

  showsInfos = this.tmdbService.getShowsInfosWithTmdb(
    this.tmdbShowQueries,
    this.showsInfosWithoutTmdb,
  );

  readonly observePageSentinel = afterRenderEffect({
    read: (onCleanup) => {
      this.normalizedQuery();
      this.visibleCount();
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
    },
  });

  constructor() {
    afterNextRender(() => {
      this.searchInput()?.nativeElement.focus?.();
    });
  }

  loadNextPage(): void {
    if (!this.hasMoreShows()) return;
    this.visibleCount.update((count) => count + SHOWS_PAGE_SIZE);
  }

  searchByNavigating(): void {
    this.router.navigate([], {
      queryParams: { q: this.searchValue() || null },
      replaceUrl: true,
    });
  }
}
