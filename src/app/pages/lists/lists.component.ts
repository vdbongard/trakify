import { Component, computed, effect, inject, input, viewChild } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { TmdbService } from '../shows/data/tmdb.service';
import { TranslationService } from '../shows/data/translation.service';
import { ListService } from './data/list.service';
import { ListApiService } from './data/list.api.service';
import { DialogService } from '@services/dialog.service';
import { QueryErrorNoticeService } from '@services/query-error-notice.service';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { SyncService } from '@services/sync.service';
import type { ShowInfo } from '@type/Show';
import { injectQuery } from '@tanstack/angular-query';
import { MatTabNav, MatTabsModule } from '@angular/material/tabs';
import { ShowsComponent } from '@shared/components/shows/shows.component';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { SwipeDirective } from '@shared/directives/swipe.directive';
import { mod } from '@helper/mod';
import { onKeyArrow } from '@helper/onKeyArrow';
import { SpinnerComponent } from '@shared/components/spinner/spinner.component';
import { InfiniteScrollComponent } from '@shared/components/infinite-scroll/infinite-scroll.component';
import { ErrorText } from '@shared/components/error-text/error-text.component';
import { SHOWS_PAGE_SIZE } from '@constants';
import { createPagedSlice } from '@helper/pagedSlice';
import { noticeRefreshErrors } from '@helper/queryErrorNotice';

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
  router = inject(Router);
  listService = inject(ListService);
  listApi = inject(ListApiService);
  dialogService = inject(DialogService);
  tmdbService = inject(TmdbService);
  translationService = inject(TranslationService);
  title = inject(Title);
  queryErrorNotice = inject(QueryErrorNoticeService);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });
  private readonly syncService = inject(SyncService);

  slug = input<string>();

  tabs = viewChild(MatTabNav);

  isRestoring = computed(() => this.queryPersistence?.isRestoring() ?? false);

  lists = this.listService.lists;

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

  listItemsQuery = injectQuery(() =>
    this.listApi.listItemsQueryOptions(this.activeList()?.ids.trakt),
  );

  showsInfosWithoutTmdb = computed<ShowInfo[]>(() => {
    const items = this.listItemsQuery.data() ?? [];
    return items
      .map((item): ShowInfo => ({ show: this.translationService.translateShow(item.show) }))
      .sort((a, b) => (a.show?.title ?? '').localeCompare(b.show?.title ?? ''));
  });

  pagedShowsInfosWithoutTmdb = createPagedSlice(this.showsInfosWithoutTmdb, {
    resetOn: () => this.activeList()?.ids.trakt,
  });

  shows = computed(() => this.pagedShowsInfosWithoutTmdb.items().map((s) => s.show));

  tmdbShowQueries = this.tmdbService.getTmdbShowQueries(this.shows);

  isTmdbPending = computed(() => {
    const queries = this.tmdbShowQueries();
    return queries.some((q) => q.status() === 'pending');
  });

  isInitialTmdbPending = computed(
    () =>
      this.pagedShowsInfosWithoutTmdb.visibleCount() === SHOWS_PAGE_SIZE && this.isTmdbPending(),
  );

  isNextPageTmdbPending = computed(
    () => this.pagedShowsInfosWithoutTmdb.visibleCount() > SHOWS_PAGE_SIZE && this.isTmdbPending(),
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

  showsInfos = this.tmdbService.getShowsInfosWithTmdb(
    this.tmdbShowQueries,
    this.pagedShowsInfosWithoutTmdb.items,
  );

  private readonly refreshErrorNotice = effect(() => {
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
