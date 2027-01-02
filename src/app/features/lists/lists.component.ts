import { Component, computed, effect, inject, input, viewChild } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { TmdbService } from '@core/data/tmdb/tmdb.service';
import { TranslationService } from '@core/data/translations/translation.service';
import { ListService } from '@core/data/lists/list.service';
import { ListApiService } from '@core/data/lists/list.api.service';
import { DialogService } from '@shared/dialogs/dialog.service';
import { QueryErrorNoticeService } from '@core/query/query-error-notice.service';
import { QueryPersistenceService } from '@core/query/query-persistence.service';
import { SyncService } from '@core/sync/sync.service';
import type { ShowInfo } from '@type/Show';
import { injectQuery } from '@tanstack/angular-query';
import { MatTabNav, MatTabsModule } from '@angular/material/tabs';
import { ShowsComponent } from '@shared/ui/shows/shows.component';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { SwipeDirective } from '@shared/directives/swipe.directive';
import { mod } from '@shared/utils/mod';
import { onKeyArrow } from '@shared/utils/on-key-arrow';
import { SpinnerComponent } from '@shared/ui/spinner/spinner.component';
import { InfiniteScrollComponent } from '@shared/ui/infinite-scroll/infinite-scroll.component';
import { ErrorText } from '@shared/ui/error-text/error-text.component';
import { createRoutePagedSlice } from '@shared/paging/create-route-paged-slice';
import { matchShowSlug } from '@core/data/shows/get-show-slug';
import { ViewTransitionService } from '@core/transitions/view-transition.service';
import { noticeRefreshErrors } from '@core/query/query-error-notice';

@Component({
  selector: 't-lists',
  imports: [
    RouterLink,
    MatTabsModule,
    ShowsComponent,
    MatButtonModule,
    MatIconModule,
    SwipeDirective,
    SpinnerComponent,
    InfiniteScrollComponent,
    ErrorText,
  ],
  templateUrl: './lists.component.html',
  styleUrl: './lists.component.scss',
  providers: [QueryErrorNoticeService],
})
export default class ListsComponent {
  slug = input<string>();

  private readonly router = inject(Router);
  private readonly listService = inject(ListService);
  private readonly listApi = inject(ListApiService);
  private readonly dialogService = inject(DialogService);
  private readonly tmdbService = inject(TmdbService);
  private readonly translationService = inject(TranslationService);
  private readonly title = inject(Title);
  private readonly queryErrorNotice = inject(QueryErrorNoticeService);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });
  private readonly syncService = inject(SyncService);
  private readonly viewTransition = inject(ViewTransitionService);

  tabs = viewChild(MatTabNav);

  listItemsQuery = injectQuery(() =>
    this.listApi.listItemsQueryOptions(this.activeList()?.ids.trakt),
  );

  isRestoring = computed(() => this.queryPersistence?.isRestoring() ?? false);

  isListsPending = computed(
    () =>
      this.isRestoring() ||
      (this.lists().length === 0 && this.syncService.isSyncingTarget('lists')),
  );

  validSlug = computed(() => {
    const slug = this.slug();
    const lists = this.lists();
    if (!slug || !lists?.length) return undefined;
    return lists.findIndex((list) => list.ids.slug === slug) >= 0 ? slug : undefined;
  });

  activeListIndex = computed(() => {
    const slug = this.validSlug();
    if (!slug) return undefined;
    return this.lists().findIndex((list) => list.ids.slug === slug);
  });

  activeList = computed(() => {
    const index = this.activeListIndex();
    if (index === undefined) return undefined;
    return this.lists()[index];
  });

  showsInfosWithoutTmdb = computed<ShowInfo[]>(() => {
    const items = this.listItemsQuery.data() ?? [];
    return items
      .map((item): ShowInfo => ({ show: this.translationService.translateShow(item.show) }))
      .sort((a, b) => (a.show?.title ?? '').localeCompare(b.show?.title ?? ''));
  });

  shows = computed(() => this.pagedShowsInfosWithoutTmdb.items().map((s) => s.show));

  isTmdbPending = computed(() => {
    const queries = this.tmdbShowQueries();
    return queries.some((q) => q.status() === 'pending');
  });

  isInitialTmdbPending = computed(
    () => this.pagedShowsInfosWithoutTmdb.isFirstPage() && this.isTmdbPending(),
  );

  isListItemsPending = computed(
    () =>
      this.lists().length > 0 &&
      (this.listItemsQuery.isLoading() ||
        this.isInitialTmdbPending() ||
        !this.activeList() ||
        (this.showsInfosWithoutTmdb().length === 0 &&
          this.syncService.isSyncingTarget('listItems'))),
  );

  lists = this.listService.lists;

  pagedShowsInfosWithoutTmdb = createRoutePagedSlice(this.showsInfosWithoutTmdb, {
    resetOn: () => this.activeList()?.ids.trakt,
    ensureVisible: matchShowSlug(
      this.viewTransition.returningShowSlug(),
      (showInfo) => showInfo.show,
    ),
  });

  tmdbShowQueries = this.tmdbService.getTmdbShowQueries(this.shows);

  showsInfos = this.tmdbService.getShowsInfosWithTmdb(
    this.tmdbShowQueries,
    this.pagedShowsInfosWithoutTmdb.items,
  );

  readonly refreshErrorNotice = effect(() => {
    if (!this.listItemsQuery.data()) return;
    noticeRefreshErrors(
      this.queryErrorNotice,
      [this.listItemsQuery.error()],
      () => void this.listItemsQuery.refetch(),
    );
  });

  readonly redirect = effect(() => {
    if (this.isListsPending()) return;
    const lists = this.lists();

    const slug = this.slug();

    if (lists.length === 0) {
      if (slug) void this.router.navigate([]);
      return;
    }

    const index = slug ? lists.findIndex((list) => list.ids.slug === slug) : -1;

    if (!slug || index === -1) {
      void this.router.navigate([], {
        queryParamsHandling: 'merge',
        queryParams: { slug: lists[0].ids.slug },
      });
    }
  });

  readonly setTitle = effect(() => {
    const activeList = this.activeList();
    if (activeList) {
      this.title.setTitle(`${activeList.name} - Lists - Trakify`);
    } else {
      this.title.setTitle('Lists - Trakify');
    }
  });

  constructor() {
    onKeyArrow({
      arrowLeft: () => void this.previous(),
      arrowRight: () => void this.next(),
    });
  }

  async previous(): Promise<void> {
    if (!this.tabs()) return;

    const newListIndex = mod(this.tabs()!.selectedIndex - 1, this.lists()?.length);
    const list = this.lists()?.[newListIndex];
    if (!list) return;

    await this.router.navigate([], { queryParams: { slug: list.ids.slug } });
  }

  async next(): Promise<void> {
    if (!this.tabs()) return;

    const newListIndex = mod(this.tabs()!.selectedIndex + 1, this.lists()?.length);
    const list = this.lists()?.[newListIndex];
    if (!list) return;

    await this.router.navigate([], { queryParams: { slug: list.ids.slug } });
  }
}
